import { and, eq } from "drizzle-orm";

/** The components that the editor of this lesson offers, for a student's work with `?definitionId=`. */
export default defineEventHandler(async (event) => {
  const { id } = await openLesson(event, uuidParam(event));
  const { definitionId } = getQuery(event);
  const { definitions } = tables;
  const [work] = definitionId ? await asUser(event, (db) => db.select({ document: definitions.document }).from(definitions)
    .where(and(eq(definitions.id, toUuid(definitionId, "The definition")), eq(definitions.lessonId, id), visibleTo(db, requireUser(event))))) : [];
  return sendJson(event, await lessonTemplates(id, work?.document));
});
