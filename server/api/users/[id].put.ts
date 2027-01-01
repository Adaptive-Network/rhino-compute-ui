import { isAdminRole } from "#shared/roles";

/** Gives someone a role. */
export default defineEventHandler(async (event) => {
  if (!isAdminRole(requireUser(event).roles)) throw forbidden("Only admins can change roles");
  const roles = toRoles((await readObject(event)).role);
  if (!(await setRoles(getRouterParam(event, "id")!, roles))) throw notFound("Person");
  return { roles };
});
