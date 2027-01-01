export default defineEventHandler(async (event) => {
  requireUser(event);
  await removeComment(event, uuidParam(event));
  return sendNoContent(event);
});
