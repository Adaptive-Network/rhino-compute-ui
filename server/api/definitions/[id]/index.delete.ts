import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { removeFiles, runPath } from "../../../compute/files";

/** Its runs go with it, and so do their files. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const runs = await asUser(event, async (db) => {
    const [definition] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), inArray(tables.definitions.workspaceId, ownedBy(db, requireUser(event))), isNull(tables.definitions.learnerId)));
    if (!definition) throw notFound("Definition");
    const [step] = await db.select({ title: tables.steps.title, definitionId: tables.steps.definitionId }).from(tables.steps).where(or(eq(tables.steps.definitionId, id), eq(tables.steps.solutionId, id)));
    if (step) throw createError({ statusCode: 409, statusMessage: step.definitionId === id ? `The step "${step.title}" starts from this definition` : `This is the finished version of the step "${step.title}"` });
    const runs = await db.select({ id: tables.runs.id, workspaceId: tables.runs.workspaceId }).from(tables.runs).where(eq(tables.runs.definitionId, id));
    await db.delete(tables.definitions).where(eq(tables.definitions.id, id));
    return runs;
  });
  await removeFiles(runs.flatMap((run) => [runPath(run, "output.json"), runPath(run, "definition.ghx")]));
  return { deleted: true };
});
