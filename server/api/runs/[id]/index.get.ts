import { and, eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const [run] = await asUser(event, (db) => selectRuns(db).where(and(eq(tables.runs.id, uuidParam(event)), runsOf(db, requireUser(event)))));
  if (!run) throw notFound("Run");
  return run;
});
