export default defineEventHandler(async (event) => {
  requireUser(event);
  const id = uuidParam(event);
  await renameOrganisation(event, id, toName((await readObject(event)).name));
  return { id };
});
