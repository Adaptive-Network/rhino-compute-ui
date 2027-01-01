export default defineEventHandler(async (event) => {
  requireUser(event);
  await setMember(event, uuidParam(event), getRouterParam(event, "userId")!, toOrganisationRoles((await readObject(event)).role));
  return { changed: true };
});
