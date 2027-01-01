/** Only without workspaces and courses, so that nobody deletes the work of others by accident. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await deleteOrganisation(event, uuidParam(event));
  return { deleted: true };
});
