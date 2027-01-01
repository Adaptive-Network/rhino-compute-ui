/** Puts one person in a stream, or in none with null. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const body = await readObject(event);
  await setStream(event, uuidParam(event), toEmail(body.email), body.streamId === null ? null : toUuid(body.streamId, "The stream"));
  return { saved: true };
});
