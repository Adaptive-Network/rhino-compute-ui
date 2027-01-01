/** Declines an invitation, or takes one back. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await deleteInvitation(event, uuidParam(event));
  return { deleted: true };
});
