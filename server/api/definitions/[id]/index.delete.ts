import { and, eq, isNull } from "drizzle-orm";
import { tryCleanUp } from "../../../compute/cleanup";

/** Its runs go with it, and so do their files. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const [definition] = await asUser(event, (db) => db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), editableBy(db, requireUser(event)), isNull(tables.definitions.learnerId))));
  if (!definition) throw notFound("Definition");
  const [step] = await usesOf(event, id);
  if (step) throw createError({ statusCode: 409, statusMessage: step.isStart ? `The step "${step.title}" starts from this definition` : `This is the finished version of the step "${step.title}"` });
  await asUser(event, (db) => db.delete(tables.definitions).where(eq(tables.definitions.id, id)));
  await tryCleanUp();
  return { deleted: true };
});
