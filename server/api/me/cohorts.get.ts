/** Cohorts that the user is on the class list of, and can still join. */
export default defineEventHandler((event) => {
  requireUser(event);
  return waitingCohorts(event);
});
