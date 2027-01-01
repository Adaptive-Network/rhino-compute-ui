import { asc } from "drizzle-orm";
import { isAdminRole, roleChoiceOf } from "#shared/roles";

/** Everyone who has signed in, for admins. */
export default defineEventHandler(async (event) => {
  if (!isAdminRole(requireUser(event).roles)) throw forbidden("Only admins can see this");
  const { id, email, roles, createdAt } = tables.users;
  const people = await asUser(event, (db) => db.select({ id, email, roles, createdAt }).from(tables.users).orderBy(asc(createdAt)));
  return people.map(({ roles, ...person }) => ({ ...person, role: roleChoiceOf(roles), isFixed: isFirstAdmin(person) }));
});
