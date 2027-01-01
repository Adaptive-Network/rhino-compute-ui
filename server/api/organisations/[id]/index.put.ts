/** Changes only what is in the body. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const id = uuidParam(event);
  const body = await readObject(event);
  if (body.type !== undefined) await setOrganisationType(event, id, toOrganisationType(body.type));
  if (body.name !== undefined) await renameOrganisation(event, id, toName(body.name));
  return { id };
});
