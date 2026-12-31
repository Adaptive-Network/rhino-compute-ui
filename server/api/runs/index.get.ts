import { and, desc, eq } from "drizzle-orm";

const MAX = 1000;

/** Runs, newest first: all of them, or those of a definition or workspace. */
export default defineEventHandler(async (event) => {
  const { definitionId, workspaceId, limit } = getQuery(event);
  return selectRuns(await useDb())
    .where(and(
      definitionId ? eq(tables.runs.definitionId, String(definitionId)) : undefined,
      workspaceId ? eq(tables.runs.workspaceId, String(workspaceId)) : undefined,
    ))
    .orderBy(desc(tables.runs.createdAt))
    .limit(Math.min(Math.max(Number(limit) || 100, 1), MAX));
});
