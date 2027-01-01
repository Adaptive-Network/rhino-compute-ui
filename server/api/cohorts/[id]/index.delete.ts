export default defineEventHandler(async (event) => {
  requireUser(event);
  await deleteCohort(event, uuidParam(event));
  return { deleted: true };
});
