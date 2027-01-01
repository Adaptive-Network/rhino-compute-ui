export default defineEventHandler(async (event) => {
  requireUser(event);
  return createOrganisation(event, toName((await readObject(event)).name));
});
