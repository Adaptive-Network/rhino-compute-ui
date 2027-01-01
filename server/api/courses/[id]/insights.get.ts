/** How a course does, for its instructor, or a part of its students with `?cohortId=` or `?streamId=`. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const { courseId, ...group } = await taughtClass(event, uuidParam(event), getQuery(event));
  return courseInsights(courseId, group);
});
