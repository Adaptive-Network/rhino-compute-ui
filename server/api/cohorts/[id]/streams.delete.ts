export default defineEventHandler(async (event) => {
  requireUser(event);
  await deleteStream(event, uuidParam(event), toUuid((await readObject(event)).id, "The stream"));
  return { deleted: true };
});
