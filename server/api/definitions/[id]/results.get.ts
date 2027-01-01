import { and, eq, isNotNull } from "drizzle-orm";

/** How many outputs of work on a step came out like those of the finished version. Students see it, so only numbers. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { definitions } = tables;
  const [work] = await asUser(event, (db) => db.select({ id: definitions.id, stepId: definitions.stepId }).from(definitions)
    .where(and(eq(definitions.id, uuidParam(event)), isNotNull(definitions.stepId), visibleTo(db, user))));
  if (!work) throw notFound("Definition");
  const results = (await resultsOf(work.stepId!, work.id))?.results;
  return results ? { same: results.filter((result) => result === "same").length, unclear: results.filter((result) => result === "unclear").length, total: results.length } : null;
});
