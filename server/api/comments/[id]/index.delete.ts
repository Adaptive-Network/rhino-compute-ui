export default defineEventHandler(async (event) => {
  await removeComment(event, uuidParam(event));
  return sendNoContent(event);
});
