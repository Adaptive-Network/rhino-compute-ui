/** A cohort with its class list, for who teaches it. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  return cohortDetails(event, uuidParam(event));
});
