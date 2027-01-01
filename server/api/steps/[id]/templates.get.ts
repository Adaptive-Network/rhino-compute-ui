import { and, eq } from "drizzle-orm";

/** The components that the editor of this step offers, for a student's work with `?definitionId=`. All with `?all`, for who teaches it. */
export default defineEventHandler(async (event) => {
  const { id, isTaught } = await openStep(event, uuidParam(event));
  const { definitionId, all } = getQuery(event);
  if (isTaught && all !== undefined) return sendJson(event, await workshopTemplates(id));
  const { definitions } = tables;
  const [work] = definitionId ? await asUser(event, (db) => db.select({ document: definitions.document }).from(definitions)
    .where(and(eq(definitions.id, toUuid(definitionId, "The definition")), eq(definitions.stepId, id), visibleTo(db, requireUser(event))))) : [];
  return sendJson(event, await stepTemplates(id, work?.document));
});
