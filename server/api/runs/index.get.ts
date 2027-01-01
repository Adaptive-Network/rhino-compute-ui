import { and, desc, eq, isNull, or } from "drizzle-orm";

const MAX = 1000;

/** Runs, newest first: those that the user started, or all of a definition or workspace, students' included. */
export default defineEventHandler(async (event) => {
  const { definitionId, workspaceId, limit } = getQuery(event);
  return asUser(event, (db) => selectRuns(db)
    .where(and(
      runsOf(db, requireUser(event)),
      definitionId || workspaceId ? undefined : or(eq(tables.runs.userId, requireUser(event).id), isNull(tables.runs.userId)),
      definitionId ? eq(tables.runs.definitionId, String(definitionId)) : undefined,
      workspaceId ? eq(tables.runs.workspaceId, String(workspaceId)) : undefined,
    ))
    .orderBy(desc(tables.runs.createdAt))
    .limit(Math.min(Math.max(Number(limit) || 100, 1), MAX)));
});
