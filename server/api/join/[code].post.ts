export default defineEventHandler(async (event) => {
  requireUser(event);
  return joinByCode(event, getRouterParam(event, "code") ?? "");
});
