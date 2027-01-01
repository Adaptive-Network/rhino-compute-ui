/** The cohorts of a course that the user teaches. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  return cohortsOf(event, uuidParam(event));
});
