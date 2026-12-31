import { desc, eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const { definitionId } = getQuery(event);
  const query = selectRuns(await useDb()).orderBy(desc(tables.runs.createdAt)).limit(100);
  return definitionId ? query.where(eq(tables.runs.definitionId, String(definitionId))) : query;
});
