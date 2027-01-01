export default defineEventHandler(async (event) => {
  await leave(event, uuidParam(event));
  return sendNoContent(event);
});
