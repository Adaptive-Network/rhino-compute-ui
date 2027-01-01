import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { removeFiles, runPath } from "../../../compute/files";

/** Its runs go with it, and so do their files. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const runs = await asUser(event, async (db) => {
    const [definition] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), inArray(tables.definitions.workspaceId, ownedBy(db, requireUser(event))), isNull(tables.definitions.learnerId)));
    if (!definition) throw notFound("Definition");
    const [lesson] = await db.select({ title: tables.lessons.title, definitionId: tables.lessons.definitionId }).from(tables.lessons).where(or(eq(tables.lessons.definitionId, id), eq(tables.lessons.solutionId, id)));
    if (lesson) throw createError({ statusCode: 409, statusMessage: lesson.definitionId === id ? `The lesson "${lesson.title}" starts from this definition` : `This is the finished version of the lesson "${lesson.title}"` });
    const runs = await db.select({ id: tables.runs.id, workspaceId: tables.runs.workspaceId }).from(tables.runs).where(eq(tables.runs.definitionId, id));
    await db.delete(tables.definitions).where(eq(tables.definitions.id, id));
    return runs;
  });
  await removeFiles(runs.flatMap((run) => [runPath(run, "output.json"), runPath(run, "definition.ghx")]));
  return { deleted: true };
});
