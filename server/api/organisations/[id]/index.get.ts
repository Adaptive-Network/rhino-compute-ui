import { and, asc, eq } from "drizzle-orm";
import { organisationRoleOf } from "#shared/roles";

/** An organisation, with its members and open invitations for those who manage it. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const user = requireUser(event);
  const { organisations, members, invitations, users } = tables;
  const canManage = (await accessOf(event)).organisations_manage.includes(id);
  const canChangeOwners = canManage && (await isAllowedTo(event, "can_change_owners", `organisation:${id}`));
  const canChangeType = canManage && (await isAllowedTo(event, "admin", "app:main"));
  const found = await asUser(event, async (db) => {
    const [organisation] = await db.select({ id: organisations.id, name: organisations.name, type: organisations.type, roles: members.roles }).from(organisations)
      .leftJoin(members, and(eq(members.organisationId, organisations.id), eq(members.userId, user.id))).where(eq(organisations.id, id));
    if (!organisation) throw notFound("Organisation");
    if (!canManage) return { organisation, people: [], invited: [] };
    const people = await db.select({ id: members.userId, email: users.email, roles: members.roles, createdAt: members.createdAt }).from(members)
      .leftJoin(users, eq(users.id, members.userId)).where(eq(members.organisationId, id)).orderBy(asc(members.createdAt));
    const invited = await db.select({ id: invitations.id, email: invitations.email, roles: invitations.roles, createdAt: invitations.createdAt }).from(invitations).where(eq(invitations.organisationId, id)).orderBy(asc(invitations.email));
    return { organisation, people, invited };
  });
  const withRole = <T extends { roles: typeof members.$inferSelect.roles }>({ roles, ...row }: T) => ({ ...row, role: organisationRoleOf(roles) });
  const { roles, ...organisation } = found.organisation;
  return { ...organisation, role: roles && organisationRoleOf(roles), canManage, canChangeOwners, canChangeType, members: found.people.map((row) => ({ ...withRole(row), isMe: row.id === user.id })), invitations: found.invited.map(withRole) };
});
