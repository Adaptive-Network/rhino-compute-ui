import { and, asc, eq } from "drizzle-orm";
import { organisationRoleOf } from "#shared/roles";

/** The organisations that the user can see, and invitations that they haven't answered. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { organisations, members } = tables;
  const [access, canCreate, invitations] = [await accessOf(event), await isAllowedTo(event, "admin", "app:main"), await invitationsOf(event)];
  const list = await asUser(event, (db) => db.select({ id: organisations.id, name: organisations.name, type: organisations.type, roles: members.roles }).from(organisations)
    .leftJoin(members, and(eq(members.organisationId, organisations.id), eq(members.userId, user.id))).orderBy(asc(organisations.name)));
  return {
    canCreate: canCreate && organisationKinds().length > 0,
    /** Those that are switched on. */
    kinds: organisationKinds(),
    invitations,
    organisations: list.map(({ roles, ...organisation }) => ({
      ...organisation,
      /** Null for an admin of the app, who sees organisations without being in them. */
      role: roles && organisationRoleOf(roles),
      canManage: access.organisations_manage.includes(organisation.id),
      canAddContent: !!roles?.some((role) => role !== "student"),
    })),
  };
});
