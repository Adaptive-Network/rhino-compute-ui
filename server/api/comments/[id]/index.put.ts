export default defineEventHandler(async (event) => {
  requireUser(event);
  const { isResolved } = await readObject(event);
  await resolveComment(event, uuidParam(event), toBoolean(isResolved));
  return sendNoContent(event);
});
