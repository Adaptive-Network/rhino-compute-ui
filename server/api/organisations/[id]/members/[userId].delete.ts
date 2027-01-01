/** Removes a member, or lets the user leave. What they made there stays with the organisation. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await setMember(event, uuidParam(event), getRouterParam(event, "userId")!, null);
  return { removed: true };
});
