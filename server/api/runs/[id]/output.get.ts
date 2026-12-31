import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const [run] = await (await useDb()).select({ output: tables.runs.output }).from(tables.runs).where(eq(tables.runs.id, uuidParam(event)));
  if (!run?.output) throw notFound("Output");
  return sendJson(event, run.output);
});
