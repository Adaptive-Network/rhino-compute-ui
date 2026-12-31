import { eq } from "drizzle-orm";

/** The Grasshopper file that this run solved, to open in Rhino. */
export default defineEventHandler(async (event) => {
  const [run] = await (await useDb()).select({ ghx: tables.runs.ghx, name: tables.definitions.name }).from(tables.runs)
    .leftJoin(tables.definitions, eq(tables.definitions.id, tables.runs.definitionId)).where(eq(tables.runs.id, uuidParam(event)));
  if (!run?.ghx) throw notFound("Grasshopper file");
  const name = `${(run.name ?? "definition").replace(/[^\w -]/g, "_")}.ghx`;
  setHeaders(event, { "Content-Type": "application/xml", "Content-Disposition": `attachment; filename="${name}"` });
  return run.ghx;
});
