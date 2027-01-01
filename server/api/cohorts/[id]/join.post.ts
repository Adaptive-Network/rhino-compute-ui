/** Joins a cohort whose class list has the user. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await joinAsListed(event, uuidParam(event));
  return { joined: true };
});
