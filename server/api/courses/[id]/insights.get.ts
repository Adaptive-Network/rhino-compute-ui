/** How a course does, for its instructor, or a cohort of it with `?cohortId=`. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const { courseId, cohortId } = await taughtClass(event, uuidParam(event), getQuery(event).cohortId);
  return courseInsights(courseId, cohortId);
});
