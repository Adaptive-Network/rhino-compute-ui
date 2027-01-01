import { and, eq, inArray } from "drizzle-orm";
import { removeFiles, runPath } from "../../../compute/files";

/** Its runs go with it, and so do their files. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const runs = await asUser(event, async (db) => {
    const [definition] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), inArray(tables.definitions.workspaceId, ownedBy(db, requireUser(event)))));
    if (!definition) throw notFound("Definition");
    const runs = await db.select({ id: tables.runs.id, workspaceId: tables.runs.workspaceId }).from(tables.runs).where(eq(tables.runs.definitionId, id));
    await db.delete(tables.definitions).where(eq(tables.definitions.id, id));
    return runs;
  });
  await removeFiles(runs.flatMap((run) => [runPath(run, "output.json"), runPath(run, "definition.ghx")]));
  return { deleted: true };
});
