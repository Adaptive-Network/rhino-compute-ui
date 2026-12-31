// What workflow steps read and write in the database.
import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { RunTimings, SolveOutput } from "../../shared/runs.ts";
import { useDb } from "../db/index.ts";
import { images, nodeSets, runs } from "../db/schema.ts";
import { findSnapshot, removeSandbox } from "./sandbox.ts";

/** Longer than any build may take, so an older lock is from a run that died. */
const STALE_MS = 60 * 60_000;

export async function loadRun(runId: string) {
  const db = await useDb();
  const [row] = await db.select({ run: runs, nodeSet: nodeSets }).from(runs).innerJoin(nodeSets, eq(nodeSets.id, runs.nodeSetId)).where(eq(runs.id, runId));
  if (!row) throw new Error(`run ${runId} is gone`);
  return row;
}

/** Only a running run can finish, so a cancelled one stays cancelled. */
export async function finishRun(runId: string, values: { status: "succeeded" | "failed"; error?: string; output?: SolveOutput; ghx?: string | null; timings?: RunTimings }) {
  const db = await useDb();
  await db.update(runs).set({ ...values, finishedAt: new Date() }).where(and(eq(runs.id, runId), eq(runs.status, "running")));
}

/**
 * Asks to build a snapshot. `ready`: it exists. `mine`: this run has to build it, then call `markReady` or `release`.
 * `busy`: another run is building it, so ask again later.
 */
// @lat: [[runs#Runs#Snapshots#One builder at a time]]
export async function claimImage(name: string, runId: string, exists: (name: string) => Promise<unknown> = findSnapshot) {
  const db = await useDb();
  const [row] = await db.select().from(images).where(eq(images.name, name));
  if (row?.readyAt && (await exists(name))) return "ready" as const;
  // Free to take: a new name, a snapshot that is gone, a lock of a dead run, or this run's own lock when a step is retried.
  const [claimed] = await db.insert(images).values({ name, runId })
    .onConflictDoUpdate({
      target: images.name,
      set: { runId, startedAt: new Date(), readyAt: null },
      setWhere: or(
        row?.readyAt ? and(isNotNull(images.readyAt), eq(images.runId, row.runId)) : undefined,
        and(isNull(images.readyAt), or(eq(images.runId, runId), lt(images.startedAt, new Date(Date.now() - STALE_MS)))),
      ),
    })
    .returning({ name: images.name });
  return claimed ? ("mine" as const) : ("busy" as const);
}

export async function markReady(name: string, runId: string) {
  await (await useDb()).update(images).set({ readyAt: new Date() }).where(and(eq(images.name, name), eq(images.runId, runId)));
}

/** Gives up every snapshot this run was building, and deletes what there was of it. */
export async function releaseImages(runId: string, remove: (name: string) => Promise<unknown> = removeSandbox) {
  const db = await useDb();
  const mine = await db.select().from(images).where(and(eq(images.runId, runId), isNull(images.readyAt)));
  for (const { name } of mine) {
    await remove(name);
    await db.delete(images).where(and(eq(images.name, name), eq(images.runId, runId)));
  }
}
