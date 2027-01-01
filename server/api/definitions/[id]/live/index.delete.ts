export default defineEventHandler(async (event) => {
  requireUser(event);
  await leave(event, uuidParam(event));
  return sendNoContent(event);
});
