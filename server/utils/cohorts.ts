// Cohorts and their class lists. Changes work as the server itself, because `app_user` may only read these tables: so each
// function first checks what this user may do.
import { and, asc, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type Classmate, MAX_CLASS } from "#shared/class-list";
import { type CohortDates, cohortState } from "#shared/cohorts";
import { type Db, useDb } from "../db/index";
import { allowed, classList, cohortInstructors, cohorts, courses, enrolments, organisations, streams, users } from "../db/schema";
import { isSwitchedOn } from "./access";
import { whoCanSignIn } from "./beta";
import { taughtBy, taughtCourse } from "./courses";

const emailOf = (event: H3Event) => requireUser(event).email?.toLowerCase();
const lowerEmail = sql`lower(${users.email})`;

/** Cohorts that the user teaches, as its instructor or because the course is theirs to change. Only inside `asUser`. */
const tutoredByMe = sql`${streams.id} in ${allowed("streams_teach")}`;
const taughtByMe = sql`(${cohorts.id} in ${allowed("cohorts_teach")} or ${taughtBy()})`;

/** A cohort whose students are the user's. `canManage` says whether they may change the cohort itself too. */
export async function taughtCohort(event: H3Event, id: string) {
  const [row] = await asUser(event, (db) => db.select({ cohort: cohorts, course: courses.title, organisationId: courses.organisationId, isPublished: courses.isPublished, canManage: sql<boolean>`${taughtBy()}`, hasStreams: sql<boolean>`${organisations.type} is not distinct from 'education'` })
    .from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).leftJoin(organisations, eq(organisations.id, courses.organisationId)).where(and(eq(cohorts.id, id), taughtByMe)));
  if (!row) throw notFound("Cohort");
  const { cohort, ...rest } = row;
  return { ...cohort, ...rest };
}

async function managedCohort(event: H3Event, id: string) {
  const cohort = await taughtCohort(event, id);
  if (!cohort.canManage) throw forbidden("Only the course's instructor can change this");
  return cohort;
}

/** A stream whose students are the user's: as its tutor, or because they teach the whole cohort. */
async function taughtStream(event: H3Event, id: string) {
  const [stream] = await asUser(event, (db) => db.select({ id: streams.id, cohortId: streams.cohortId, courseId: cohorts.courseId }).from(streams).innerJoin(cohorts, eq(cohorts.id, streams.cohortId))
    .innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(streams.id, id), or(tutoredByMe, taughtByMe))));
  if (!stream) throw notFound("Stream");
  return stream;
}

/** Whose numbers the user may see in a course: all of its students, or those of a cohort or stream that they teach. */
// @lat: [[cohorts#Cohorts#Who teaches one]]
export async function taughtClass(event: H3Event, courseId: string, { cohortId, streamId }: { cohortId?: unknown; streamId?: unknown }) {
  if (streamId !== undefined) {
    const stream = await taughtStream(event, toUuid(streamId, "The stream"));
    if (stream.courseId !== courseId) throw notFound("Stream");
    return { courseId, cohortId: stream.cohortId, streamId: stream.id };
  }
  if (cohortId === undefined) return { courseId: (await taughtCourse(event, courseId)).id };
  const cohort = await taughtCohort(event, toUuid(cohortId, "The cohort"));
  if (cohort.courseId !== courseId) throw notFound("Cohort");
  return { courseId, cohortId: cohort.id };
}

/** The cohorts of a course in which the user teaches, the newest first. A tutor, who has `canTeach` false, gets only their own streams. */
export const cohortsOf = (event: H3Event, courseId: string) => asUser(event, async (db) => {
  const list = await db.select({
    id: cohorts.id, name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt, canTeach: sql<boolean>`${taughtByMe}`,
    listed: sql`(select count(*) from ${classList} where ${classList.cohortId} = ${cohorts.id})`.mapWith(Number),
    joined: sql`(select count(*) from ${enrolments} where ${enrolments.cohortId} = ${cohorts.id})`.mapWith(Number),
  }).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(eq(cohorts.courseId, courseId)).orderBy(sql`${cohorts.startsAt} desc nulls last`, asc(cohorts.createdAt));
  const groups = await db.select({ id: streams.id, name: streams.name, cohortId: streams.cohortId }).from(streams).innerJoin(cohorts, eq(cohorts.id, streams.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId))
    .where(and(eq(cohorts.courseId, courseId), or(tutoredByMe, taughtByMe))).orderBy(asc(streams.name));
  // Students can read the cohort that they are in, but it isn't theirs to teach.
  return list.map((cohort) => ({ ...cohort, streams: groups.filter((group) => group.cohortId === cohort.id).map(({ id, name }) => ({ id, name })) })).filter((cohort) => cohort.canTeach || cohort.streams.length);
});

type Values = { name: string; startsAt: Date | null; endsAt: Date | null };
const checkDates = ({ startsAt, endsAt }: Omit<Values, "name">) => {
  if (startsAt && endsAt && endsAt <= startsAt) throw invalid("The cohort has to end after it starts");
};

export async function addCohort(event: H3Event, courseId: string, values: Values) {
  if (!(await taughtCourse(event, courseId)).hasCohorts) throw conflict("Turn on cohorts for this course first");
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

// ---- Streams ------------------------------------------------------------------------------------------------

/** Someone who takes the course now can't be a tutor in it, because tutors see work and what differs from the solution. */
const takesCourse = async (db: Db, courseId: string, userId: string) => {
  const [row] = await db.select({ cohortId: cohorts.id, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt }).from(enrolments).leftJoin(cohorts, eq(cohorts.id, enrolments.cohortId)).where(and(eq(enrolments.courseId, courseId), eq(enrolments.userId, userId)));
  return !!row && (!row.cohortId || cohortState(row) !== "ended");
};
/** One change at a time to who tutors or takes a course, so that nobody becomes both at once. */
export const lockPerson = (db: Db, courseId: string, userId: string) => db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`tutor${courseId}${userId}`}, 0))`);

/** Whether someone tutors a stream in a course, which they then can't take. */
export const tutorsCourse = async (db: Db, courseId: string, userId: string) =>
  (await db.select({ id: streams.id }).from(streams).innerJoin(cohorts, eq(cohorts.id, streams.cohortId)).where(and(eq(cohorts.courseId, courseId), eq(streams.tutorId, userId))).limit(1)).length > 0;

/** Adds a stream, or changes `streamId`. It always has one tutor, who can be any member of the organisation. */
// @lat: [[cohorts#Cohorts#Streams]]
export async function saveStream(event: H3Event, cohortId: string, { name, tutor }: { name: string; tutor: string }, streamId?: string) {
  const { courseId, hasStreams, organisationId } = await managedCohort(event, cohortId);
  if (!hasStreams) throw invalid("Only teaching institutions have streams");
  const db = await useDb();
  const [person] = await db.select({ id: users.id }).from(users).where(eq(lowerEmail, tutor));
  if (!person || !(await isAllowedTo(event, "member_there", `course:${courseId}`, person.id))) throw invalid("The tutor has to be a member of the organisation. An admin can invite them");
  return db.transaction(async (tx) => {
    // The type can't change meanwhile, see `setOrganisationType`.
    const [place] = await tx.select({ type: organisations.type }).from(organisations).where(eq(organisations.id, organisationId!)).for("share");
    if (place?.type !== "education") throw invalid("Only teaching institutions have streams");
    await lockList(tx, cohortId);
    await lockPerson(tx, courseId, person.id);
    if (await takesCourse(tx, courseId, person.id)) throw conflict("Someone who takes this course can't be a tutor in it");
    const [same] = await tx.select({ id: streams.id }).from(streams).where(and(eq(streams.cohortId, cohortId), eq(sql`lower(${streams.name})`, name.toLowerCase()), streamId ? ne(streams.id, streamId) : undefined));
    if (same) throw conflict("There is a stream with this name already");
    const values = { name, tutorId: person.id };
    const [saved] = streamId ? await tx.update(streams).set(values).where(and(eq(streams.id, streamId), eq(streams.cohortId, cohortId))).returning({ id: streams.id })
      : await tx.insert(streams).values({ ...values, cohortId }).returning({ id: streams.id });
    if (!saved) throw notFound("Stream");
    return saved;
  });
}

/** Its students stay in the cohort, without a stream. */
export async function deleteStream(event: H3Event, cohortId: string, streamId: string) {
  await managedCohort(event, cohortId);
  await (await useDb()).delete(streams).where(and(eq(streams.id, streamId), eq(streams.cohortId, cohortId)));
}

/** Gives those who joined the stream that the class list has for them. */
const syncStreams = (db: Db, cohortId: string) => db.execute(sql`
  update ${enrolments} set stream_id = ${classList.streamId} from ${classList}, ${users}
  where ${enrolments.cohortId} = ${cohortId} and ${classList.cohortId} = ${cohortId} and ${users.id} = ${enrolments.userId}
    and ${classList.email} = ${lowerEmail} and ${enrolments.streamId} is distinct from ${classList.streamId}`);

async function checkStreams(db: Db, cohortId: string, streamIds: (string | null)[]) {
  const wanted = [...new Set(streamIds.filter((id) => id !== null))];
  if (wanted.length && (await db.$count(streams, and(eq(streams.cohortId, cohortId), inArray(streams.id, wanted)))) !== wanted.length) throw notFound("Stream");
}

/** Puts someone on the class list in a stream, or in none. They are in one at most. */
// @lat: [[cohorts#Cohorts#Streams]]
export async function setStream(event: H3Event, cohortId: string, email: string, streamId: string | null) {
  await taughtCohort(event, cohortId);
  await (await useDb()).transaction(async (tx) => {
    await lockList(tx, cohortId);
    await checkStreams(tx, cohortId, [streamId]);
    const [changed] = await tx.update(classList).set({ streamId }).where(and(eq(classList.cohortId, cohortId), eq(classList.email, email))).returning({ email: classList.email });
    if (!changed) throw notFound("Student");
    await syncStreams(tx, cohortId);
  });
}

// ---- The class list ----------------------------------------------------------------------------------------

/** One change to a class list at a time, so that several together can't pass the limit. */
const lockList = (db: Db, cohortId: string) => db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.id, cohortId)).for("update");
async function checkSize(db: Db, cohortId: string) {
  const [row] = await db.select({ size: count() }).from(classList).where(eq(classList.cohortId, cohortId));
  if (row!.size > MAX_CLASS) throw conflict(`A cohort can have at most ${MAX_CLASS} students`);
}

/** Adds people, and the names and streams of those who were there without one. Nobody joins by this: they do that themselves. */
// @lat: [[cohorts#Cohorts#Class list]]
export async function addToClassList(event: H3Event, id: string, people: (Classmate & { streamId?: string | null })[]) {
  await taughtCohort(event, id);
  if (!people.length) return { added: 0 };
  const added = await (await useDb()).transaction(async (tx) => {
    await lockList(tx, id);
    await checkStreams(tx, id, people.map((person) => person.streamId ?? null));
    const before = await tx.$count(classList, eq(classList.cohortId, id));
    await tx.insert(classList).values(people.map((person) => ({ ...person, cohortId: id })))
      .onConflictDoUpdate({ target: [classList.cohortId, classList.email], set: { name: sql`coalesce(nullif(excluded.name, ''), ${classList.name})`, streamId: sql`coalesce(excluded.stream_id, ${classList.streamId})` } });
    await checkSize(tx, id);
    await syncStreams(tx, id);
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

/** Nobody can guess it. */
export const newJoinCode = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");

/** Turns the link on with a new code, so that an old link stops working, or off. */
// @lat: [[cohorts#Cohorts#Join link]]
export async function setJoinLink(event: H3Event, id: string, isOn: boolean) {
  await taughtCohort(event, id);
  const joinCode = isOn ? newJoinCode() : null;
  await (await useDb()).update(cohorts).set({ joinCode }).where(eq(cohorts.id, id));
  return { joinCode };
}

/** All about a cohort, for who teaches it. */
export async function cohortDetails(event: H3Event, id: string) {
  const cohort = await taughtCohort(event, id);
  const listed = await asUser(event, (db) => db.select({ email: classList.email }).from(classList).where(eq(classList.cohortId, id)));
  const canSignIn = await whoCanSignIn(listed.map((person) => person.email));
  return asUser(event, async (db) => {
    const instructors = await db.select({ id: users.id, email: users.email }).from(cohortInstructors).innerJoin(users, eq(users.id, cohortInstructors.userId)).where(eq(cohortInstructors.cohortId, id)).orderBy(asc(users.email));
    const joined = await db.select({ email: lowerEmail.mapWith(String), joinedAt: enrolments.createdAt }).from(enrolments).innerJoin(users, eq(users.id, enrolments.userId)).where(eq(enrolments.cohortId, id));
    const groups = await db.select({ id: streams.id, name: streams.name, tutor: users.email }).from(streams).innerJoin(users, eq(users.id, streams.tutorId)).where(eq(streams.cohortId, id)).orderBy(asc(streams.name));
    const people = await db.select({ email: classList.email, name: classList.name, streamId: classList.streamId }).from(classList).where(eq(classList.cohortId, id)).orderBy(asc(sql`coalesce(nullif(${classList.name}, ''), ${classList.email})`));
    return { ...cohort, instructors, streams: groups, people: people.map((person) => ({ ...person, hasJoined: joined.some((row) => row.email === person.email), canSignIn: canSignIn(person.email) })) };
  });
}

// ---- Joining -----------------------------------------------------------------------------------------------

const offer = { id: cohorts.id, name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt, courseId: cohorts.courseId, course: courses.title, description: courses.description, includedRuns: courses.includedRuns, isPublished: courses.isPublished };
type Offer = CohortDates & { id: string; name: string; courseId: string; isPublished: boolean };

/** Cohorts whose class list has the user, and which they haven't joined. They can't see the course yet, so the server looks. */
export async function waitingCohorts(event: H3Event) {
  const email = emailOf(event);
  if (!email) return [];
  const rows = await (await useDb()).select(offer).from(classList).innerJoin(cohorts, eq(cohorts.id, classList.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId))
    .leftJoin(enrolments, and(eq(enrolments.cohortId, cohorts.id), eq(enrolments.userId, requireUser(event).id)))
    .where(and(eq(classList.email, email), eq(courses.isPublished, true), isNull(enrolments.userId), isSwitchedOn(courses.organisationId))).orderBy(asc(cohorts.startsAt));
  return rows.filter((row) => cohortState(row) !== "ended").map(({ isPublished: _, includedRuns: __, ...row }) => row);
}

/** The cohort of a join link. Whoever has the link may know its name and course. */
export async function cohortByCode(event: H3Event, code: string) {
  // A visitor can look before signing in, and is nobody yet.
  const userId = event.context.user?.id ?? "";
  const [cohort] = await (await useDb()).select({ ...offer, hasJoined: sql<boolean>`${enrolments.userId} is not null` }).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId))
    .leftJoin(enrolments, and(eq(enrolments.cohortId, cohorts.id), eq(enrolments.userId, userId))).where(and(eq(cohorts.joinCode, code), isSwitchedOn(courses.organisationId)));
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
  await lockPerson(tx, cohort.courseId, userId);
  if (await tutorsCourse(tx, cohort.courseId, userId)) throw conflict("You are a tutor in this course, so you can't take it as well");
  // Also makes a second request at the same moment wait for the first.
  await tx.insert(enrolments).values({ courseId: cohort.courseId, userId, cohortId: cohort.id, includedRuns: sql`(select ${courses.includedRuns} from ${courses} where ${courses.id} = ${cohort.courseId})` }).onConflictDoNothing();
  const mine = and(eq(enrolments.courseId, cohort.courseId), eq(enrolments.userId, userId));
  const [now] = await tx.select({ cohortId: enrolments.cohortId }).from(enrolments).where(mine).for("update");
  if (now!.cohortId === cohort.id) return;
  const [other] = now!.cohortId ? await tx.select().from(cohorts).where(eq(cohorts.id, now!.cohortId)) : [];
  if (other && cohortState(other) !== "ended") throw conflict(`You take this course in ${other.name} already. Ask your instructor to take you off that list first`);
  await tx.update(enrolments).set({ cohortId: cohort.id, streamId: null, createdAt: new Date() }).where(mine);
}

/** For someone on the class list, whose address Neon Auth has checked. */
// @lat: [[cohorts#Cohorts#Joining]]
export async function joinAsListed(event: H3Event, id: string) {
  const email = emailOf(event);
  await (await useDb()).transaction(async (tx) => {
    await lockList(tx, id);
    const [cohort] = email ? await tx.select(offer).from(classList).innerJoin(cohorts, eq(cohorts.id, classList.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(and(eq(cohorts.id, id), eq(classList.email, email), isSwitchedOn(courses.organisationId))) : [];
    if (!cohort) throw notFound("Cohort");
    await enter(event, tx, cohort);
    await syncStreams(tx, id);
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
    await syncStreams(tx, id);
  });
  forgetAccess(event);
  return { courseId };
}
