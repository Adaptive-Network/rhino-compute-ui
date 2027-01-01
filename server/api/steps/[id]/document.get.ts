/** What the step starts from, for a student who wants to start over. */
export default defineEventHandler(async (event) => {
  const { id } = await openStep(event, uuidParam(event));
  const document = await startDocument(id);
  if (!document) throw notFound("Definition");
  return document;
});
