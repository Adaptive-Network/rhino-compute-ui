// What a workspace has used and spent. Sandboxes carry their workspace and run as tags, so Vercel's list can be split.
import { type SQL, and, count, eq, inArray, isNotNull, isNull, max, min, notInArray, or, sql } from "drizzle-orm";
import { rhinoUsd, sandboxUsd, snapshotUsd } from "../../shared/prices.ts";
import type { Spend, WorkspaceUsage } from "../../shared/runs.ts";
import { type Db, useDb } from "../db/index.ts";
import { definitions, rhinoStarts, runs, sandboxes, snapshots, workspaces } from "../db/schema.ts";
import { settleRuns } from "./credit.ts";
import { folderSize, workspaceFolder } from "./files.ts";
import { type SandboxRecord, endSandbox, findSnapshot, listSandboxes, removeSandbox, snapshotGoneAt } from "./sandbox.ts";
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
  const found: SandboxRecord[] = [];
  for await (const record of listed(workspaceId)) {
    if (record.createdAt < since) break;
    found.push(record);
  }
  await saveRecords(found);
}

/** Works out what sandboxes cost, and stores that with what they used. */
// @lat: [[workspaces#Workspaces#Spend]]
async function saveRecords(records: SandboxRecord[]) {
  if (!records.length) return;
  const db = await useDb();
  const starts = await db.select().from(rhinoStarts).where(inArray(rhinoStarts.sandbox, records.map(({ name }) => name)));
  const startOf = new Map(starts.map(({ sandbox, startedAt }) => [sandbox, startedAt.getTime()]));
  await db.insert(sandboxes).values(records.map(({ createdAt, isStopped, ...record }) => {
    const durationMs = record.durationMs ?? 0;
    const start = startOf.get(record.name);
    return {
      ...record,
      createdAt: new Date(createdAt),
      isFinal: isStopped && record.durationMs !== null,
      vercelUsd: sandboxUsd({ ...record, durationMs }),
      rhinoUsd: start === undefined ? 0 : rhinoUsd(record.vcpus, createdAt + durationMs - start),
    };
  })).onConflictDoUpdate({
    target: [sandboxes.name, sandboxes.createdAt],
    set: { durationMs: sql`excluded.duration_ms`, activeCpuMs: sql`excluded.active_cpu_ms`, isFinal: sql`excluded.is_final`, vercelUsd: sql`excluded.vercel_usd`, rhinoUsd: sql`excluded.rhino_usd` },
  });
  await settleRuns(records.flatMap(({ runId }) => runId ?? []));
}

/** Call it just before Rhino starts. A repeated step keeps the first time, because Rhino may be running since then. */
export async function recordRhinoStart(sandbox: string) {
  await (await useDb()).insert(rhinoStarts).values({ sandbox }).onConflictDoNothing();
}

export async function recordSnapshot(sandbox: string, workspaceId: string, find: typeof findSnapshot = findSnapshot) {
  const snapshot = await find(sandbox);
  if (snapshot) await (await useDb()).insert(snapshots).values({ ...snapshot, sandbox, workspaceId }).onConflictDoNothing();
}

/** Snapshots also expire by themselves. This stops counting their storage. */
// @lat: [[workspaces#Workspaces#Spend]]
export async function recordExpired(id: string, goneAt: typeof snapshotGoneAt = snapshotGoneAt) {
  const removedAt = await goneAt(id);
  if (removedAt) await (await useDb()).update(snapshots).set({ removedAt }).where(and(eq(snapshots.id, id), isNull(snapshots.removedAt)));
}

type Remover = { end: typeof endSandbox; remove: typeof removeSandbox; list: List };

/** Stops a sandbox if it still runs, and keeps what it used. */
export async function recordSandbox(name: string, { end, list }: Omit<Remover, "remove"> = { end: endSandbox, list: listSandboxes }) {
  const record = await end(name);
  if (record) {
    // The list first: a newer record would make the next sync skip older ones that it hasn't seen.
    await syncSandboxes(record.workspaceId, list).catch((error) => console.warn(`Vercel didn't list the sandboxes: ${(error as Error).message}`));
    await saveRecords([record]);
  }
}

/** Deletes a sandbox and its snapshot. Vercel then forgets it at once, so this first keeps what it used. */
export async function retireSandbox(name: string, { end, remove, list }: Remover = { end: endSandbox, remove: removeSandbox, list: listSandboxes }) {
  await recordSandbox(name, { end, list });
  await remove(name);
  const db = await useDb();
  await db.update(snapshots).set({ removedAt: new Date() }).where(and(eq(snapshots.sandbox, name), isNull(snapshots.removedAt)));
  await db.delete(rhinoStarts).where(eq(rhinoStarts.sandbox, name));
}

/** Of what was used in a workspace, the part that this user pays: their own runs, those that came with their courses, and the builds of what they own. */
const paidBy = (userId: string | null, isOwner: boolean, payer: SQL = sql`${sandboxes.userId}`) => or(userId ? eq(payer, userId) : undefined, isOwner ? isNull(payer) : undefined);
const sum = (column: unknown) => sql`coalesce(sum(${column}), 0)`.mapWith(Number);

/** What a user has spent in each of these workspaces, which may be deleted ones, or `SHARED`. With the `database` of `asUser`, its policies leave builds and storage only to who owns the workspace. */
// @lat: [[workspaces#Workspaces#Who pays]]
export async function spendByWorkspace(workspaceIds: string[], userId: string | null, database?: Db, isOwner = true): Promise<Record<string, Spend>> {
  const db = database ?? (await useDb());
  const [used, stored] = await Promise.all([
    db.select({ workspaceId: sandboxes.workspaceId, vercelUsd: sum(sandboxes.vercelUsd), rhinoUsd: sum(sandboxes.rhinoUsd) }).from(sandboxes)
      .where(and(inArray(sandboxes.workspaceId, workspaceIds), paidBy(userId, isOwner))).groupBy(sandboxes.workspaceId),
    isOwner ? db.select().from(snapshots).where(inArray(snapshots.workspaceId, workspaceIds)) : [],
  ]);
  const spend: Record<string, Spend> = {};
  const of = (id: string) => (spend[id] ??= { vercelUsd: 0, rhinoUsd: 0 });
  for (const row of used) Object.assign(of(row.workspaceId), { vercelUsd: row.vercelUsd, rhinoUsd: row.rhinoUsd });
  for (const { workspaceId: id, sizeBytes, createdAt, removedAt } of stored) of(id).vercelUsd += snapshotUsd(sizeBytes, (removedAt?.getTime() ?? Date.now()) - createdAt.getTime());
  return spend;
}

/** What a user has spent in workspaces other than these, which is on the lessons of others. */
export async function spendElsewhere(userId: string, workspaceIds: string[], db: Db): Promise<Spend> {
  const [spent] = await db.select({ vercelUsd: sum(sandboxes.vercelUsd), rhinoUsd: sum(sandboxes.rhinoUsd) }).from(sandboxes)
    .where(and(eq(sandboxes.userId, userId), notInArray(sandboxes.workspaceId, workspaceIds)));
  return spent!;
}

/** What a user has used in a workspace. Files are all of the workspace's, also those of other people's runs. */
export async function usageOf(workspaceId: string, userId: string | null, listed?: List): Promise<WorkspaceUsage> {
  const db = await useDb();
  const isVercel = computeTarget() === "vercel";
  const isCurrent = !isVercel || (await syncSandboxes(workspaceId, listed).then(() => true, (error) => {
    console.warn(`Vercel didn't list the sandboxes: ${(error as Error).message}`);
    return false;
  }));
  const [workspace] = await db.select({ ownerId: workspaces.ownerId }).from(workspaces).where(eq(workspaces.id, workspaceId));
  const isOwner = !workspace || workspace.ownerId === userId;
  const average = (column: unknown) => sql`avg(${column})`.mapWith(Number);
  const [[used], [saved], storageBytes, spend] = await Promise.all([
    isVercel
      ? db.select({ count: count(), averageMs: average(sandboxes.durationMs) }).from(sandboxes).where(and(eq(sandboxes.workspaceId, workspaceId), paidBy(userId, isOwner)))
      : db.select({ count: count(), averageMs: average(sql`(${runs.timings}->>'totalMs')::numeric`) }).from(runs).where(and(eq(runs.workspaceId, workspaceId), isNotNull(runs.finishedAt), paidBy(userId, isOwner, sql`coalesce(${runs.payerId}, ${runs.userId})`))),
    db.select({ count: count() }).from(definitions).where(and(eq(definitions.workspaceId, workspaceId), isNull(definitions.learnerId))),
    folderSize(workspaceFolder(workspaceId)),
    spendByWorkspace([workspaceId], userId, undefined, isOwner),
  ]);
  return { source: isVercel ? "vercel" : "local", isCurrent, sandboxRuns: used!.count, averageMs: used!.averageMs, definitions: saved!.count, storageBytes, spend: spend[workspaceId] ?? { vercelUsd: 0, rhinoUsd: 0 } };
}
