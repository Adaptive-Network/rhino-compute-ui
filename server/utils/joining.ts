// Courses for who isn't in them yet: the public library, and links that let people in. This works as the server itself,
// because visitors may not have signed in. So every query here says what is public.
import { and, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type CourseItem, lessonsIn, stepsIn } from "#shared/courses";
import { type Db, useDb } from "../db/index";
import { courses, enrolments, lessons, members, steps, users } from "../db/schema";
import { isSwitchedOn } from "./access";
import { cohortByCode, joinByLink, lockPerson, newJoinCode, tutorsCourse } from "./cohorts";
import { courseTree, taughtCourse } from "./courses";

/** What anyone may see: published, open to all, and of the global organisation. */
// @lat: [[courses#Courses#Library]]
const isPublic = and(courses.isPublished, courses.isOpen, isNull(courses.organisationId))!;
const about = { id: courses.id, title: courses.title, description: courses.description, includedRuns: courses.includedRuns };

/** The newest first. */
export async function library() {
  const inCourse = sql`from ${lessons} where ${lessons.courseId} = ${courses.id}`;
  return (await useDb()).select({
    ...about,
    lessonCount: sql`(select count(*) ${inCourse})`.mapWith(Number),
    stepCount: sql`(select count(*) from ${steps} where ${steps.lessonId} in (select ${lessons.id} ${inCourse}))`.mapWith(Number),
  }).from(courses).where(isPublic).orderBy(sql`${courses.createdAt} desc`);
}

/** Titles only. The ids of steps stay here, as nobody outside the course can open them. */
const outline = (tree: CourseItem[]): CourseItem[] => {
  let count = 0;
  const strip = (items: CourseItem[]): CourseItem[] => items.map(({ kind, title, hasEditor, items: inside }) => ({ id: String(count++), kind, title, ...(hasEditor !== undefined && { hasEditor }), items: strip(inside) }));
  return strip(tree);
};
const detailsOf = async (db: Db, courseId: string) => {
  const tree = outline(await courseTree(db, courseId));
  return { tree, lessonCount: lessonsIn(tree).length, stepCount: stepsIn(tree).length };
};
const hasJoined = async (event: H3Event, db: Db, courseId: string) => {
  const userId = event.context.user?.id;
  return !!userId && (await db.$count(enrolments, and(eq(enrolments.courseId, courseId), eq(enrolments.userId, userId)))) > 0;
};

export async function publicCourse(event: H3Event, id: string) {
  const db = await useDb();
  const [course] = await db.select(about).from(courses).where(and(eq(courses.id, id), isPublic));
  if (!course) throw notFound("Course");
  return { ...course, ...(await detailsOf(db, id)), hasJoined: await hasJoined(event, db, id) };
}

// ---- Links ----------------------------------------------------------------------------------------------------

/** Turns the course's link on with a new code, so that an old link stops working, or off. */
// @lat: [[courses#Courses#Invite link]]
export async function setCourseLink(event: H3Event, id: string, isOn: boolean) {
  await taughtCourse(event, id);
  const joinCode = isOn ? newJoinCode() : null;
  await (await useDb()).update(courses).set({ joinCode }).where(eq(courses.id, id));
  return { joinCode };
}

const courseByCode = async (db: Db, code: string) => {
  const [course] = await db.select({ ...about, isPublished: courses.isPublished }).from(courses).where(and(eq(courses.joinCode, code), isSwitchedOn(courses.organisationId)));
  return course;
};

/** What a link is for. It can be of a course or of one of its cohorts. Whoever has it may know what is in the course. */
export async function offerByCode(event: H3Event, code: string) {
  const db = await useDb();
  const course = await courseByCode(db, code);
  if (course) return { ...course, cohort: null, ...(await detailsOf(db, course.id)), hasJoined: await hasJoined(event, db, course.id) };
  const { id: _, name, startsAt, endsAt, courseId, course: title, hasJoined: joined, ...rest } = await cohortByCode(event, code);
  return { ...rest, id: courseId, title, cohort: { name, startsAt, endsAt }, ...(await detailsOf(db, courseId)), hasJoined: joined };
}

/** Joins with a link, for a course without cohorts too. */
// @lat: [[courses#Courses#Invite link]]
export async function joinByCode(event: H3Event, code: string) {
  const userId = requireUser(event).id;
  const db = await useDb();
  if (!(await courseByCode(db, code))) return joinByLink(event, code);
  const courseId = await db.transaction(async (tx) => {
    // Again and locked, because the link may be turned off or the course closed meanwhile.
    const [course] = await tx.select({ id: courses.id, isPublished: courses.isPublished, includedRuns: courses.includedRuns }).from(courses).where(eq(courses.joinCode, code)).for("share");
    if (!course) throw notFound("Course");
    if (!course.isPublished) throw conflict("This course isn't open yet");
    await lockPerson(tx, course.id, userId);
    if (await tutorsCourse(tx, course.id, userId)) throw conflict("You are a tutor in this course, so you can't take it as well");
    await tx.insert(enrolments).values({ courseId: course.id, userId, isInvited: true, includedRuns: course.includedRuns })
      .onConflictDoUpdate({ target: [enrolments.courseId, enrolments.userId], set: { isInvited: true } });
    return course.id;
  });
  forgetAccess(event);
  return { courseId };
}

/** Whoever can take the course now keeps it when it stops being open to everyone. */
// @lat: [[courses#Courses#Joining]]
export async function keepStudents(courseId: string) {
  const isStillIn = (organisationId: SQL) => sql`exists (select 1 from ${members} where ${members.organisationId} = ${organisationId} and ${members.userId} = ${enrolments.userId} and 'student' = any(${members.roles}))`;
  await (await useDb()).update(enrolments).set({ isInvited: true }).where(and(eq(enrolments.courseId, courseId), isNull(enrolments.cohortId), sql`exists (select 1 from ${courses} where ${courses.id} = ${enrolments.courseId} and ${courses.isOpen} and ${or(
    and(isNull(courses.organisationId), sql`exists (select 1 from ${users} where ${users.id} = ${enrolments.userId} and 'student' = any(${users.roles}))`), isStillIn(sql`${courses.organisationId}`))})`));
}

/** Takes someone out of the course. Their work and progress wait in case they come back. Those in a cohort are on its class list. */
export async function removeStudent(event: H3Event, courseId: string, userId: string) {
  await taughtCourse(event, courseId);
  const [removed] = await (await useDb()).delete(enrolments).where(and(eq(enrolments.courseId, courseId), eq(enrolments.userId, userId), isNull(enrolments.cohortId))).returning({ userId: enrolments.userId });
  if (!removed) throw notFound("Student");
}
