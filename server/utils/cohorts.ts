// Cohorts and their class lists. Changes work as the server itself, because `app_user` may only read these tables: so each
// function first checks what this user may do.
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type Classmate, MAX_CLASS } from "#shared/class-list";
import { type CohortDates, cohortState } from "#shared/cohorts";
import { type Db, useDb } from "../db/index";
import { allowed, classList, cohortInstructors, cohorts, courses, enrolments, users } from "../db/schema";
import { isAllowed } from "./access";
import { taughtBy, taughtCourse } from "./courses";

const conflict = (message: string) => createError({ statusCode: 409, statusMessage: message });
const emailOf = (event: H3Event) => requireUser(event).email?.toLowerCase();
const lowerEmail = sql`lower(${users.email})`;

/** Cohorts that the user teaches, as its instructor or because the course is theirs to change. Only inside `asUser`. */
const taughtByMe = sql`(${cohorts.id} in ${allowed("cohorts_teach")} or ${taughtBy()})`;

/** A cohort whose students are the user's. `canManage` says whether they may change the cohort itself too. */
export async function taughtCohort(event: H3Event, id: string) {
  const [row] = await asUser(event, (db) => db.select({ cohort: cohorts, course: courses.title, organisationId: courses.organisationId, isPublished: courses.isPublished, canManage: sql<boolean>`${taughtBy()}` })
    .from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(cohorts.id, id), taughtByMe)));
  if (!row) throw notFound("Cohort");
  const { cohort, ...rest } = row;
  return { ...cohort, ...rest };
}

async function managedCohort(event: H3Event, id: string) {
  const cohort = await taughtCohort(event, id);
  if (!cohort.canManage) throw forbidden("Only the course's instructor can change this");
  return cohort;
}

/** Whose numbers the user may see in a course: all of its students, or with `cohortId` only those of a cohort that they teach. */
// @lat: [[cohorts#Cohorts#Who teaches one]]
export async function taughtClass(event: H3Event, courseId: string, cohortId: unknown) {
  if (cohortId === undefined) return { courseId: (await taughtCourse(event, courseId)).id, cohortId: undefined };
  const cohort = await taughtCohort(event, toUuid(cohortId, "The cohort"));
  if (cohort.courseId !== courseId) throw notFound("Cohort");
  return { courseId, cohortId: cohort.id };
}

/** The cohorts of a course that the user teaches, the newest first. */
export const cohortsOf = (event: H3Event, courseId: string) => asUser(event, (db) => db.select({
  id: cohorts.id, name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt,
  listed: sql`(select count(*) from ${classList} where ${classList.cohortId} = ${cohorts.id})`.mapWith(Number),
  joined: sql`(select count(*) from ${enrolments} where ${enrolments.cohortId} = ${cohorts.id})`.mapWith(Number),
}).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(cohorts.courseId, courseId), taughtByMe)).orderBy(sql`${cohorts.startsAt} desc nulls last`, asc(cohorts.createdAt)));

type Values = { name: string; startsAt: Date | null; endsAt: Date | null };
const checkDates = ({ startsAt, endsAt }: Omit<Values, "name">) => {
  if (startsAt && endsAt && endsAt <= startsAt) throw invalid("The cohort has to end after it starts");
};

export async function addCohort(event: H3Event, courseId: string, values: Values) {
  await taughtCourse(event, courseId);
  checkDates(values);
  const [cohort] = await (await useDb()).insert(cohorts).values({ ...values, courseId }).returning({ id: cohorts.id });
  return cohort!;
}

export async function changeCohort(event: H3Event, id: string, values: Partial<Values>) {
  checkDates({ ...(await managedCohort(event, id)), ...values });
  if (Object.keys(values).length) await (await useDb()).update(cohorts).set(values).where(eq(cohorts.id, id));
}

/** Its students keep their work and progress. In a course that is open to them they go on without a cohort. */
export async function deleteCohort(event: H3Event, id: string) {
  await managedCohort(event, id);
  await (await useDb()).delete(cohorts).where(eq(cohorts.id, id));
}

// ---- Its instructors ---------------------------------------------------------------------------------------

/** Someone who is an instructor already, in the place that the course belongs to. */
// @lat: [[cohorts#Cohorts#Who teaches one]]
export async function addCohortInstructor(event: H3Event, id: string, email: string) {
  const { courseId } = await managedCohort(event, id);
  const db = await useDb();
  const [person] = await db.select({ id: users.id }).from(users).where(eq(lowerEmail, email));
  if (!person || !(await isAllowedTo(event, "instructor_there", `course:${courseId}`, person.id))) throw invalid("There is no instructor with this address here. An admin has to give them that role first");
  await db.insert(cohortInstructors).values({ cohortId: id, userId: person.id }).onConflictDoNothing();
}

export async function removeCohortInstructor(event: H3Event, id: string, userId: string) {
  await managedCohort(event, id);
  await (await useDb()).delete(cohortInstructors).where(and(eq(cohortInstructors.cohortId, id), eq(cohortInstructors.userId, userId)));
}

// ---- The class list ----------------------------------------------------------------------------------------

/** One change to a class list at a time, so that several together can't pass the limit. */
const lockList = (db: Db, cohortId: string) => db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.id, cohortId)).for("update");
async function checkSize(db: Db, cohortId: string) {
  const [row] = await db.select({ size: count() }).from(classList).where(eq(classList.cohortId, cohortId));
  if (row!.size > MAX_CLASS) throw conflict(`A cohort can have at most ${MAX_CLASS} students`);
}

/** Adds people, and the names of those who were there without one. Nobody joins by this: they do that themselves. */
// @lat: [[cohorts#Cohorts#Class list]]
export async function addToClassList(event: H3Event, id: string, people: Classmate[]) {
  await taughtCohort(event, id);
  if (!people.length) return { added: 0 };
  const added = await (await useDb()).transaction(async (tx) => {
    await lockList(tx, id);
    const before = await tx.$count(classList, eq(classList.cohortId, id));
    await tx.insert(classList).values(people.map((person) => ({ ...person, cohortId: id })))
      .onConflictDoUpdate({ target: [classList.cohortId, classList.email], set: { name: sql`coalesce(nullif(excluded.name, ''), ${classList.name})` } });
    await checkSize(tx, id);
    return (await tx.$count(classList, eq(classList.cohortId, id))) - before;
  });
  return { added };
}

/** Takes someone off the list and out of the course. Their work and progress wait in case they come back. */
export async function removeFromClassList(event: H3Event, id: string, email: string) {
  await taughtCohort(event, id);
  await (await useDb()).transaction(async (tx) => {
    await tx.delete(classList).where(and(eq(classList.cohortId, id), eq(classList.email, email)));
    await tx.delete(enrolments).where(and(eq(enrolments.cohortId, id), inArray(enrolments.userId, tx.select({ id: users.id }).from(users).where(eq(lowerEmail, email)))));
  });
}

/** Turns the link on with a new code, so that an old link stops working, or off. */
// @lat: [[cohorts#Cohorts#Join link]]
export async function setJoinLink(event: H3Event, id: string, isOn: boolean) {
  await taughtCohort(event, id);
  const joinCode = isOn ? Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") : null;
  await (await useDb()).update(cohorts).set({ joinCode }).where(eq(cohorts.id, id));
  return { joinCode };
}

/** All about a cohort, for who teaches it. */
export async function cohortDetails(event: H3Event, id: string) {
  const cohort = await taughtCohort(event, id);
  return asUser(event, async (db) => {
    const instructors = await db.select({ id: users.id, email: users.email }).from(cohortInstructors).innerJoin(users, eq(users.id, cohortInstructors.userId)).where(eq(cohortInstructors.cohortId, id)).orderBy(asc(users.email));
    const joined = await db.select({ email: lowerEmail.mapWith(String), joinedAt: enrolments.createdAt }).from(enrolments).innerJoin(users, eq(users.id, enrolments.userId)).where(eq(enrolments.cohortId, id));
    const people = await db.select({ email: classList.email, name: classList.name }).from(classList).where(eq(classList.cohortId, id)).orderBy(asc(sql`coalesce(nullif(${classList.name}, ''), ${classList.email})`));
    return { ...cohort, instructors, people: people.map((person) => ({ ...person, hasJoined: joined.some((row) => row.email === person.email), canSignIn: isAllowed(person.email) })) };
  });
}

// ---- Joining -----------------------------------------------------------------------------------------------

const offer = { id: cohorts.id, name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt, courseId: cohorts.courseId, course: courses.title, description: courses.description, isPublished: courses.isPublished };
type Offer = CohortDates & { id: string; name: string; courseId: string; isPublished: boolean };

/** Cohorts whose class list has the user, and which they haven't joined. They can't see the course yet, so the server looks. */
export async function waitingCohorts(event: H3Event) {
  const email = emailOf(event);
  if (!email) return [];
  const rows = await (await useDb()).select(offer).from(classList).innerJoin(cohorts, eq(cohorts.id, classList.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId))
    .leftJoin(enrolments, and(eq(enrolments.cohortId, cohorts.id), eq(enrolments.userId, requireUser(event).id)))
    .where(and(eq(classList.email, email), eq(courses.isPublished, true), isNull(enrolments.userId))).orderBy(asc(cohorts.startsAt));
  return rows.filter((row) => cohortState(row) !== "ended").map(({ isPublished: _, ...row }) => row);
}

/** The cohort of a join link. Whoever has the link may know its name and course. */
export async function cohortByCode(event: H3Event, code: string) {
  const { id: userId } = requireUser(event);
  const [cohort] = await (await useDb()).select({ ...offer, hasJoined: sql<boolean>`${enrolments.userId} is not null` }).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId))
    .leftJoin(enrolments, and(eq(enrolments.cohortId, cohorts.id), eq(enrolments.userId, userId))).where(eq(cohorts.joinCode, code));
  if (!cohort) throw createError({ statusCode: 404, statusMessage: "This link doesn't work any more. Ask your instructor for a new one" });
  return cohort;
}

/**
 * Puts the user in a cohort, and so in its course. Someone who took the course on their own or in a cohort that has ended
 * moves to this one with their work and progress. Call it only after checking their address or the link.
 */
async function enter(event: H3Event, tx: Db, cohort: Offer) {
  const userId = requireUser(event).id;
  if (!cohort.isPublished) throw conflict("This course isn't open yet");
  if (cohortState(cohort) === "ended") throw conflict(`${cohort.name} has ended`);
  // Also makes a second request at the same moment wait for the first.
  await tx.insert(enrolments).values({ courseId: cohort.courseId, userId, cohortId: cohort.id }).onConflictDoNothing();
  const mine = and(eq(enrolments.courseId, cohort.courseId), eq(enrolments.userId, userId));
  const [now] = await tx.select({ cohortId: enrolments.cohortId }).from(enrolments).where(mine).for("update");
  if (now!.cohortId === cohort.id) return;
  const [other] = now!.cohortId ? await tx.select().from(cohorts).where(eq(cohorts.id, now!.cohortId)) : [];
  if (other && cohortState(other) !== "ended") throw conflict(`You take this course in ${other.name} already. Ask your instructor to take you off that list first`);
  await tx.update(enrolments).set({ cohortId: cohort.id, createdAt: new Date() }).where(mine);
}

/** For someone on the class list, whose address Neon Auth has checked. */
// @lat: [[cohorts#Cohorts#Joining]]
export async function joinAsListed(event: H3Event, id: string) {
  const email = emailOf(event);
  await (await useDb()).transaction(async (tx) => {
    await lockList(tx, id);
    const [cohort] = email ? await tx.select(offer).from(classList).innerJoin(cohorts, eq(cohorts.id, classList.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(cohorts.id, id), eq(classList.email, email))) : [];
    if (!cohort) throw notFound("Cohort");
    await enter(event, tx, cohort);
  });
  forgetAccess(event);
}

/** For someone with the link, who is on the class list from then on. */
// @lat: [[cohorts#Cohorts#Join link]]
export async function joinByLink(event: H3Event, code: string) {
  const { id, courseId } = await cohortByCode(event, code);
  const email = emailOf(event);
  await (await useDb()).transaction(async (tx) => {
    await lockList(tx, id);
    // Again, because the link may have been turned off meanwhile.
    const [cohort] = await tx.select(offer).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(cohorts.id, id), eq(cohorts.joinCode, code)));
    if (!cohort) throw notFound("Cohort");
    await enter(event, tx, cohort);
    if (email) await tx.insert(classList).values({ cohortId: id, email }).onConflictDoNothing();
    await checkSize(tx, id);
  });
  forgetAccess(event);
  return { courseId };
}
