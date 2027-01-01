export default defineEventHandler(async (event) => {
  requireUser(event);
  const body = await readObject(event);
  return createOrganisation(event, toName(body.name), toOrganisationType(body.type ?? "general"));
});
