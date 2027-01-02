// What workflow steps read and write in the database.
import { and, asc, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { LibraryTemplate } from "../../shared/nodepen.ts";
import type { RunTimings } from "../../shared/runs.ts";
import { visibleTemplates } from "../../shared/templates.ts";
import { useDb } from "../db/index.ts";
import { images, pluginParts, plugins, runs, workspaces } from "../db/schema.ts";
import { defaultTemplates } from "../db/templates.ts";
import { pluginPath, readFile } from "./files.ts";
import { findSnapshot } from "./sandbox.ts";
import { retireSandbox } from "./usage.ts";

/** Longer than any build may take, so an older lock is from a run that died. */
const STALE_MS = 60 * 60_000;

export async function loadRun(runId: string) {
  const db = await useDb();
  const [row] = await db.select({ run: runs, workspace: workspaces }).from(runs).innerJoin(workspaces, eq(workspaces.id, runs.workspaceId)).where(eq(runs.id, runId));
  if (!row) throw new Error(`run ${runId} is gone`);
  return row;
}

/** The plugins that arrived completely. */
export async function loadPlugins(workspaceId: string) {
  const db = await useDb();
  return db.select({ id: plugins.id, fileName: plugins.fileName, sha256: sql<string>`${plugins.sha256}` }).from(plugins)
    .where(and(eq(plugins.workspaceId, workspaceId), isNotNull(plugins.sha256))).orderBy(asc(plugins.createdAt));
}

export async function readPlugin(workspaceId: string, id: string) {
  const content = await readFile(pluginPath(workspaceId, id));
  if (!content) throw new Error("A plugin's file is gone. Delete it from the workspace and upload it again.");
  return content;
}

/** Puts an upload together. */
export async function joinParts(id: string) {
  const db = await useDb();
  const parts = await db.select({ content: pluginParts.content }).from(pluginParts).where(eq(pluginParts.pluginId, id)).orderBy(asc(pluginParts.index));
  return Buffer.concat(parts.map((part) => part.content));
}

type Lists = Pick<typeof workspaces.$inferSelect, "language" | "ownTemplates" | "library" | "componentFilter">;
export const templatesOf = ({ language, ownTemplates, library, componentFilter }: Lists) =>
  visibleTemplates({ base: ownTemplates ?? defaultTemplates[language], hasOwnList: !!ownTemplates, library: library ?? [], filter: componentFilter });

/** Counts again what the editor shows. Call it after changing anything that has a say in that. */
export async function countTemplates(workspaceId: string) {
  const db = await useDb();
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId));
  if (workspace) await db.update(workspaces).set({ templateCount: templatesOf(workspace).length }).where(eq(workspaces.id, workspaceId));
}

export async function saveLibrary(workspaceId: string, library: LibraryTemplate[], libraryImage: string) {
  await (await useDb()).update(workspaces).set({ library, libraryImage }).where(eq(workspaces.id, workspaceId));
  await countTemplates(workspaceId);
}

/** Deletes the snapshots that a workspace had before its contents changed, or all of them without `current`, half-built ones too. */
export async function removeOldImages(workspaceId: string, current?: string, remove: (name: string) => Promise<unknown> = retireSandbox) {
  const db = await useDb();
  const old = await db.select().from(images).where(and(eq(images.workspaceId, workspaceId), current ? and(isNotNull(images.readyAt), ne(images.name, current)) : undefined));
  for (const { name } of old) {
    await remove(name);
    await db.delete(images).where(eq(images.name, name));
  }
}

/** Notes which workflow does a run, unless the run is over already, such as cancelled while its workflow was starting. */
// @lat: [[runs#Runs#Starting and cancelling]]
export async function beginRun(runId: string, workflowRunId: string) {
  const db = await useDb();
  const [run] = await db.update(runs).set({ workflowRunId }).where(and(eq(runs.id, runId), eq(runs.status, "running"))).returning({ id: runs.id });
  return !!run;
}

/** Only a running run can finish, so a cancelled one stays cancelled. */
export async function finishRun(runId: string, values: { status: "succeeded" | "failed"; error?: string; hasOutput?: boolean; hasGhx?: boolean; timings?: RunTimings }) {
  const db = await useDb();
  await db.update(runs).set({ ...values, finishedAt: new Date() }).where(and(eq(runs.id, runId), eq(runs.status, "running")));
}

/**
 * Asks to build a snapshot. `ready`: it exists. `mine`: this run has to build it, then call `markReady` or `release`.
 * `busy`: another run is building it, so ask again later.
 */
// @lat: [[runs#Runs#Snapshots#One builder at a time]]
export async function claimImage(name: string, runId: string, workspaceId: string | null, exists: (name: string) => Promise<unknown> = findSnapshot) {
  const db = await useDb();
  const [row] = await db.select().from(images).where(eq(images.name, name));
  if (row?.readyAt && (await exists(name))) return "ready" as const;
  // Free to take: a new name, a snapshot that is gone, a lock of a dead run, or this run's own lock when a step is retried.
  const [claimed] = await db.insert(images).values({ name, runId, workspaceId })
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

/** Whether a snapshot can be used, without asking to build it. */
export async function isImageReady(name: string, exists: (name: string) => Promise<unknown> = findSnapshot) {
  const [row] = await (await useDb()).select().from(images).where(eq(images.name, name));
  return !!row?.readyAt && !!(await exists(name));
}

export async function markReady(name: string, runId: string) {
  await (await useDb()).update(images).set({ readyAt: new Date() }).where(and(eq(images.name, name), eq(images.runId, runId)));
}

/** Gives up every snapshot this run was building, and deletes what there was of it. */
export async function releaseImages(runId: string, remove: (name: string) => Promise<unknown> = retireSandbox) {
  const db = await useDb();
  const mine = await db.select().from(images).where(and(eq(images.runId, runId), isNull(images.readyAt)));
  for (const { name } of mine) {
    await remove(name);
    await db.delete(images).where(and(eq(images.name, name), eq(images.runId, runId)));
  }
}
