/** Gives someone a role. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const roles = toRoles((await readObject(event)).role);
  // After the body, which can take a while to arrive.
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins can change roles");
  if (!(await setRoles(getRouterParam(event, "id")!, roles))) throw notFound("Person");
  return { roles };
});
