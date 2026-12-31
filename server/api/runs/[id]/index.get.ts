import { and, eq, inArray } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const db = await useDb();
  const [run] = await selectRuns(db).where(and(eq(tables.runs.id, uuidParam(event)), inArray(tables.runs.workspaceId, ownedBy(db, requireUser(event)))));
  if (!run) throw notFound("Run");
  return run;
});
