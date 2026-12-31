import { eq } from "drizzle-orm";
import { readFile, runPath } from "../../../compute/files";

export default defineEventHandler(async (event) => {
  const [run] = await (await useDb()).select().from(tables.runs).where(eq(tables.runs.id, uuidParam(event)));
  const output = run?.hasOutput && (await readFile(runPath(run, "output.json")));
  if (!output) throw notFound("Output");
  return sendJson(event, output);
});
