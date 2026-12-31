import { and, desc, eq, inArray } from "drizzle-orm";

const MAX = 1000;

/** The user's runs, newest first: all of them, or those of a definition or workspace. */
export default defineEventHandler(async (event) => {
  const { definitionId, workspaceId, limit } = getQuery(event);
  const db = await useDb();
  return selectRuns(db)
    .where(and(
      inArray(tables.runs.workspaceId, ownedBy(db, requireUser(event))),
      definitionId ? eq(tables.runs.definitionId, String(definitionId)) : undefined,
      workspaceId ? eq(tables.runs.workspaceId, String(workspaceId)) : undefined,
    ))
    .orderBy(desc(tables.runs.createdAt))
    .limit(Math.min(Math.max(Number(limit) || 100, 1), MAX));
});
