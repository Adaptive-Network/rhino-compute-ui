/** How a course does, for its instructor. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  return courseInsights(id);
});
