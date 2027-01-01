/** The components that the editor of this lesson offers. */
export default defineEventHandler(async (event) => {
  const { id } = await openLesson(event, uuidParam(event));
  return sendJson(event, await lessonTemplates(id));
});
