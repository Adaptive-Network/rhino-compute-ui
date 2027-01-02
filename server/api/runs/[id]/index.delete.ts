import { and, eq } from "drizzle-orm";

/** Cancels a run. */
export default defineEventHandler(async (event) => {
  const { id, workspaceId, workflowRunId, status } = tables.runs;
  const [run] = await asUser(event, (db) => db.select({ id, workspaceId, workflowRunId }).from(tables.runs).where(and(eq(id, uuidParam(event)), runsOf(db, requireUser(event)), eq(status, "running"))));
  if (!run || !(await endRun(run, { status: "cancelled" }))) throw createError({ statusCode: 409, statusMessage: "This run has already ended" });
  return { cancelled: true };
});
