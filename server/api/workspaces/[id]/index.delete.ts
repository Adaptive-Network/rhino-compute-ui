import { and, count, eq } from "drizzle-orm";
import { tryCleanUp } from "../../../compute/cleanup";

/** Only without definitions. Its files and snapshots follow, see server/compute/cleanup.ts. */
export default defineEventHandler(async (event) => {
  const { id, ownerId } = await managedWorkspace(event, getRouterParam(event, "id")!);
  const active = and(eq(tables.runs.workspaceId, id), eq(tables.runs.status, "running"));
  const remove = (isLast: boolean) => asUser(event, async (db) => {
    const [used] = await db.select({ count: count(), work: count(tables.definitions.learnerId) }).from(tables.definitions).where(eq(tables.definitions.workspaceId, id));
    if (used?.count) throw createError({ statusCode: 409, statusMessage: `${used.count} definition${used.count === 1 ? " is" : "s are"} in this workspace${used.work ? `, of which ${used.work} by students on lessons` : ""}` });
    const builds = await db.select({ id: tables.runs.id, workspaceId: tables.runs.workspaceId, workflowRunId: tables.runs.workflowRunId }).from(tables.runs).where(active);
    if (builds.length && isLast) throw createError({ statusCode: 409, statusMessage: "A build has just started in this workspace. Try again" });
    if (builds.length) return builds;
    await db.insert(tables.formerWorkspaces).values({ id, ownerId: ownerId! });
    await db.delete(tables.workspaces).where(eq(tables.workspaces.id, id));
    return [];
  });
  // A build would go on without its workspace, and nobody could cancel it any more.
  const builds = await remove(false);
  for (const build of builds) await endRun(build, { status: "cancelled" });
  if (builds.length) await remove(true);
  await tryCleanUp();
  return { deleted: true };
});
