export default defineEventHandler(async (event) => {
  requireUser(event);
  return { organisationId: await acceptInvitation(event, uuidParam(event)) };
});
