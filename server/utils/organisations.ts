// Organisations, their members and invitations. All of it works as the server itself, because `app_user` may only read
// these tables. So each function first asks OpenFGA whether this user may do it.
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type OrganisationRole, type OrganisationType, organisationRoleOf } from "#shared/roles";
import { type Db, useDb } from "../db/index";
import { cohorts, courses, enrolments, invitations, members, organisations, streams, users, workspaces } from "../db/schema";


/** Refuses without telling whether the organisation exists, unless the user can see it. */
async function need(event: H3Event, id: string, relation: "can_manage" | "can_change_owners" | "can_add_content") {
  if (!(await accessOf(event)).organisations_view.includes(id)) throw notFound("Organisation");
  if (!(await isAllowedTo(event, relation, `organisation:${id}`))) throw forbidden(relation === "can_add_content" ? "Only instructors and admins of the organisation can add to it" : relation === "can_manage" ? "Only admins of the organisation can do this" : "Only owners can decide who is an owner");
}

function needKind(type: OrganisationType) {
  if (!organisationKinds().includes(type)) throw forbidden("This kind of organisation is switched off");
}

/** Whoever makes it is its first owner. */
export async function createOrganisation(event: H3Event, name: string, type: OrganisationType) {
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins of the app can make organisations");
  needKind(type);
  const added = await (await useDb()).transaction(async (tx) => {
    const [organisation] = await tx.insert(organisations).values({ name, type }).returning({ id: organisations.id });
    await tx.insert(members).values({ organisationId: organisation!.id, userId: requireUser(event).id, roles: ["owner"] });
    return organisation!;
  });
  forgetAccess(event);
  return added;
}

export async function renameOrganisation(event: H3Event, id: string, name: string) {
  await need(event, id, "can_manage");
  await (await useDb()).update(organisations).set({ name }).where(eq(organisations.id, id));
}

/** Only for admins of the app, because it decides what an organisation can use. */
// @lat: [[organisations#Organisations#Kinds]]
export async function setOrganisationType(event: H3Event, id: string, type: OrganisationType) {
  await need(event, id, "can_manage");
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins of the app can change the type of an organisation");
  needKind(type);
  await (await useDb()).transaction(async (tx) => {
    await tx.select().from(organisations).where(eq(organisations.id, id)).for("update");
    const [used] = type === "education" ? [] : await tx.select({ id: streams.id }).from(streams).innerJoin(cohorts, eq(cohorts.id, streams.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(eq(courses.organisationId, id)).limit(1);
    if (used) throw conflict("Delete the streams in its courses first");
    await tx.update(organisations).set({ type }).where(eq(organisations.id, id));
  });
}

export async function deleteOrganisation(event: H3Event, id: string) {
  await need(event, id, "can_change_owners");
  const db = await useDb();
  await db.transaction(async (tx) => {
    await tx.select().from(organisations).where(eq(organisations.id, id)).for("update");
    const [[ofCourses], [ofWorkspaces]] = [await tx.select({ n: count() }).from(courses).where(eq(courses.organisationId, id)), await tx.select({ n: count() }).from(workspaces).where(eq(workspaces.organisationId, id))];
    if (ofCourses!.n || ofWorkspaces!.n) throw conflict("Delete its courses and workspaces first");
    await tx.delete(organisations).where(eq(organisations.id, id));
  });
}

/** Where the user may add a workspace or course: an organisation, or null for outside of any. */
export async function toOrganisation(event: H3Event, value: unknown) {
  if (value === undefined || value === null) return null;
  const id = toUuid(value, "The organisation");
  await need(event, id, "can_add_content");
  return id;
}

export async function invite(event: H3Event, organisationId: string, email: string, roles: OrganisationRole[]) {
  await need(event, organisationId, roles.includes("owner") ? "can_change_owners" : "can_manage");
  const db = await useDb();
  const [member] = await db.select({ id: members.userId }).from(members).innerJoin(users, eq(users.id, members.userId)).where(and(eq(members.organisationId, organisationId), eq(sql`lower(${users.email})`, email)));
  if (member) throw conflict("They are a member already");
  const invitedBy = requireUser(event).id;
  const [existing] = await db.select({ roles: invitations.roles }).from(invitations).where(and(eq(invitations.organisationId, organisationId), eq(invitations.email, email)));
  if (existing?.roles.includes("owner")) await need(event, organisationId, "can_change_owners");
  const [invitation] = await db.insert(invitations).values({ organisationId, email, roles, invitedBy })
    .onConflictDoUpdate({ target: [invitations.organisationId, invitations.email], set: { roles, invitedBy } }).returning({ id: invitations.id });
  return invitation;
}

/** The user's own, with the name of the organisation, which they can't see yet. */
export async function invitationsOf(event: H3Event) {
  const email = requireUser(event).email?.toLowerCase();
  if (!email) return [];
  const list = await (await useDb()).select({ id: invitations.id, organisation: organisations.name, roles: invitations.roles }).from(invitations)
    .innerJoin(organisations, eq(organisations.id, invitations.organisationId)).where(and(eq(invitations.email, email), isSwitchedOn(invitations.organisationId))).orderBy(asc(organisations.name));
  return list.map(({ roles, ...invitation }) => ({ ...invitation, role: organisationRoleOf(roles) }));
}

const isFor = (event: H3Event, invitation: { email: string }) => requireUser(event).email?.toLowerCase() === invitation.email;

/** Only for the person with that address, which Neon Auth has checked. */
// @lat: [[organisations#Organisations#Members]]
export async function acceptInvitation(event: H3Event, id: string) {
  const db = await useDb();
  const organisationId = await db.transaction(async (tx) => {
    const [invitation] = await tx.delete(invitations).where(and(eq(invitations.id, id), isSwitchedOn(invitations.organisationId))).returning();
    // Also when it is someone else's. The error undoes the delete.
    if (!invitation || !isFor(event, invitation)) throw notFound("Invitation");
    const { organisationId, roles } = invitation;
    await tx.insert(members).values({ organisationId, userId: requireUser(event).id, roles }).onConflictDoNothing();
    return organisationId;
  });
  forgetAccess(event);
  return organisationId;
}

/** Declines it, or takes it back. */
export async function deleteInvitation(event: H3Event, id: string) {
  const db = await useDb();
  const [invitation] = await db.select().from(invitations).where(eq(invitations.id, id));
  if (!invitation) throw notFound("Invitation");
  if (!isFor(event, invitation)) {
    await need(event, invitation.organisationId, "can_manage");
    if (invitation.roles.includes("owner")) await need(event, invitation.organisationId, "can_change_owners");
  }
  await db.delete(invitations).where(eq(invitations.id, id));
}

/** Changes what a member is, or removes them with `null`. Anyone can remove themselves, except the last owner. */
// @lat: [[organisations#Organisations#Members]]
export async function setMember(event: H3Event, organisationId: string, userId: string, roles: OrganisationRole[] | null) {
  const isLeaving = roles === null && userId === requireUser(event).id;
  if (!isLeaving) await need(event, organisationId, roles?.includes("owner") ? "can_change_owners" : "can_manage");
  const db = await useDb();
  const isOwner = async (from: Db) => {
    const list = await from.select().from(members).where(eq(members.organisationId, organisationId)).for("update");
    const member = list.find((row) => row.userId === userId);
    if (!member) throw notFound("Member");
    return { was: member.roles.includes("owner"), isLast: list.filter((row) => row.roles.includes("owner")).length === 1 };
  };
  // Asked before the transaction, because PGlite has one connection.
  const mayChangeOwners = isLeaving || (await isAllowedTo(event, "can_change_owners", `organisation:${organisationId}`));
  await db.transaction(async (tx) => {
    const owner = await isOwner(tx);
    if (owner.was && !mayChangeOwners) throw forbidden("Only owners can decide who is an owner");
    if (owner.was && owner.isLast && !roles?.includes("owner")) throw conflict("Make someone else an owner first");
    const which = and(eq(members.organisationId, organisationId), eq(members.userId, userId));
    if (roles) await tx.update(members).set({ roles }).where(which);
    else {
      await tx.delete(members).where(which);
      // What they could only keep as a member. With a link or a cohort they can come back.
      await tx.update(enrolments).set({ isInvited: false }).where(and(eq(enrolments.userId, userId), inArray(enrolments.courseId, tx.select({ id: courses.id }).from(courses).where(eq(courses.organisationId, organisationId)))));
    }
  });
  forgetAccess(event);
}
