/** Who registered for the beta, for admins. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins can see this");
  return betaList();
});
