import { and, eq, isNotNull } from "drizzle-orm";

/** What differs between work on a step and the finished version, for whoever teaches the course. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { definitions } = tables;
  const [work] = await asUser(event, (db) => db.select({ id: definitions.id, document: definitions.document, stepId: definitions.stepId }).from(definitions)
    .where(and(eq(definitions.id, uuidParam(event)), isNotNull(definitions.stepId), visibleTo(db, user))));
  if (!work) throw notFound("Definition");
  const step = await openStep(event, work.stepId!);
  if (!step.isStaff) throw notFound("Definition");
  const [found, ran] = await Promise.all([differencesOf(step.id, work.document), resultsOf(step.id, work.id)]);
  if (!found) throw notFound("Finished version");
  return { ...found, ...ran! };
});
