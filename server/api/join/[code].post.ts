export default defineEventHandler(async (event) => {
  requireUser(event);
  return joinByLink(event, getRouterParam(event, "code") ?? "");
});
