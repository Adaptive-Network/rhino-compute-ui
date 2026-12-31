import { and, eq, inArray } from "drizzle-orm";
import { readFile, runPath } from "../../../compute/files";

/** The Grasshopper file that this run solved, to open in Rhino. */
export default defineEventHandler(async (event) => {
  const db = await useDb();
  const [run] = await db.select({ id: tables.runs.id, workspaceId: tables.runs.workspaceId, hasGhx: tables.runs.hasGhx, name: tables.definitions.name }).from(tables.runs)
    .leftJoin(tables.definitions, eq(tables.definitions.id, tables.runs.definitionId)).where(and(eq(tables.runs.id, uuidParam(event)), inArray(tables.runs.workspaceId, ownedBy(db, requireUser(event)))));
  const ghx = run?.hasGhx && (await readFile(runPath(run, "definition.ghx")));
  if (!ghx) throw notFound("Grasshopper file");
  const name = `${(run.name ?? "definition").replace(/[^\w -]/g, "_")}.ghx`;
  setHeaders(event, { "Content-Type": "application/xml", "Content-Disposition": `attachment; filename="${name}"` });
  return ghx;
});
