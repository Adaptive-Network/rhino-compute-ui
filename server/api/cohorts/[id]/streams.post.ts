export default defineEventHandler(async (event) => {
  requireUser(event);
  const body = await readObject(event);
  return saveStream(event, uuidParam(event), { name: toName(body.name), tutor: toEmail(body.tutor) });
});
