// What a workspace has used. Sandboxes carry their workspace as a tag, so Vercel's list of sandboxes can be split by it.
import { and, count, eq, isNotNull, max, min, sql } from "drizzle-orm";
import type { WorkspaceUsage } from "../../shared/runs.ts";
import { useDb } from "../db/index.ts";
import { definitions, runs, sandboxes } from "../db/schema.ts";
import { folderSize, workspaceFolder } from "./files.ts";
import { type SandboxRecord, listSandboxes } from "./sandbox.ts";
import { computeTarget } from "./target.ts";

type List = (workspaceId: string) => AsyncIterable<SandboxRecord>;

/**
 * Copies what Vercel reports about a workspace's sandboxes. Vercel forgets a stopped sandbox after 14 days, so this
 * runs after every run too, and the totals are from the copy.
 */
// @lat: [[workspaces#Workspaces#Usage]]
export async function syncSandboxes(workspaceId: string, listed: List = listSandboxes) {
  const db = await useDb();
  // Newest first. Everything older than both the last known sandbox and the oldest unfinished one can't change any more.
  const own = eq(sandboxes.workspaceId, workspaceId);
  const [known] = await db.select({ newest: max(sandboxes.createdAt), unfinished: sql`${min(sandboxes.createdAt)} filter (where not ${sandboxes.isFinal})`.mapWith(sandboxes.createdAt) }).from(sandboxes).where(own);
  const since = Math.min(known?.newest?.getTime() ?? 0, known?.unfinished?.getTime() ?? Infinity);
  const found: (typeof sandboxes.$inferInsert)[] = [];
  for await (const { name, createdAt, durationMs, isStopped } of listed(workspaceId)) {
    if (createdAt < since) break;
    found.push({ name, workspaceId, createdAt: new Date(createdAt), durationMs, isFinal: isStopped && durationMs !== null });
  }
  if (!found.length) return;
  await db.insert(sandboxes).values(found).onConflictDoUpdate({
    target: [sandboxes.name, sandboxes.createdAt],
    set: { durationMs: sql`excluded.duration_ms`, isFinal: sql`excluded.is_final` },
  });
}

export async function usageOf(workspaceId: string, listed?: List): Promise<WorkspaceUsage> {
  const db = await useDb();
  const isVercel = computeTarget() === "vercel";
  const isCurrent = !isVercel || (await syncSandboxes(workspaceId, listed).then(() => true, (error) => {
    console.warn(`Vercel didn't list the sandboxes: ${(error as Error).message}`);
    return false;
  }));
  const average = (column: unknown) => sql`avg(${column})`.mapWith(Number);
  const [[used], [saved], storageBytes] = await Promise.all([
    isVercel
      ? db.select({ count: count(), averageMs: average(sandboxes.durationMs) }).from(sandboxes).where(eq(sandboxes.workspaceId, workspaceId))
      : db.select({ count: count(), averageMs: average(sql`(${runs.timings}->>'totalMs')::numeric`) }).from(runs).where(and(eq(runs.workspaceId, workspaceId), isNotNull(runs.finishedAt))),
    db.select({ count: count() }).from(definitions).where(eq(definitions.workspaceId, workspaceId)),
    folderSize(workspaceFolder(workspaceId)),
  ]);
  return { source: isVercel ? "vercel" : "local", isCurrent, sandboxRuns: used!.count, averageMs: used!.averageMs, definitions: saved!.count, storageBytes };
}
