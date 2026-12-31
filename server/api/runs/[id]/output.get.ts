import { and, eq, inArray } from "drizzle-orm";
import { readFile, runPath } from "../../../compute/files";

export default defineEventHandler(async (event) => {
  const db = await useDb();
  const [run] = await db.select().from(tables.runs).where(and(eq(tables.runs.id, uuidParam(event)), inArray(tables.runs.workspaceId, ownedBy(db, requireUser(event)))));
  const output = run?.hasOutput && (await readFile(runPath(run, "output.json")));
  if (!output) throw notFound("Output");
  return sendJson(event, output);
});
