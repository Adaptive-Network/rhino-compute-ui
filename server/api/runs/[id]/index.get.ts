import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const [run] = await selectRuns(await useDb()).where(eq(tables.runs.id, uuidParam(event)));
  if (!run) throw notFound("Run");
  return run;
});
