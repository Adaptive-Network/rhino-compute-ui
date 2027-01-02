import { and, asc, eq, sql } from "drizzle-orm";

/** The courses that the user can see: published ones, and those that they teach. */
export default defineEventHandler((event) => {
  const user = requireUser(event);
  const { courses, organisations, lessons, steps, enrolments, progress, definitions } = tables;
  const ofCourse = sql`${steps} join ${lessons} on ${lessons.id} = ${steps.lessonId} and ${lessons.courseId} = ${courses.id}`;
  const inCourse = sql`select count(*) from ${steps} join ${lessons} on ${lessons.id} = ${steps.lessonId} where ${lessons.courseId} = ${courses.id}`;
  return asUser(event, (db) => db.select({
    id: courses.id,
    title: courses.title,
    description: courses.description,
    isPublished: courses.isPublished,
    organisation: organisations.name,
    /** In the public library, where everyone finds it. */
    isPublic: sql<boolean>`${courses.isPublished} and ${courses.isOpen} and ${courses.organisationId} is null`,
    isTaught: sql<boolean>`${taughtBy(user)}`,
    isAssisted: sql<boolean>`${assistedBy()}`,
    isOwn: sql<boolean>`${courses.instructorId} = ${user.id}`,
    /** When this user last did something in it: as its student, or as its instructor. */
    lastActiveAt: sql<string>`to_json(greatest(${enrolments.createdAt},
      (select max(greatest(${progress.startedAt}, ${progress.completedAt}, ${progress.activeAt})) from ${progress}, ${ofCourse} where ${progress.stepId} = ${steps.id} and ${progress.userId} = ${user.id}),
      (select max(${definitions.updatedAt}) from ${definitions}, ${ofCourse} where ${definitions.stepId} = ${steps.id} and ${definitions.learnerId} = ${user.id}),
      case when ${courses.instructorId} = ${user.id} then greatest(${courses.updatedAt}, (select max(${steps.updatedAt}) from ${ofCourse})) end,
      case when ${enrolments.userId} is null then ${courses.createdAt} end))`,
    isEnrolled: sql<boolean>`${enrolments.userId} is not null`,
    lessonCount: sql`(select count(*) from ${lessons} where ${lessons.courseId} = ${courses.id})`.mapWith(Number),
    stepCount: sql`(${inCourse})`.mapWith(Number),
    doneCount: sql`(${inCourse} and ${steps.id} in (select ${progress.stepId} from ${progress} where ${progress.userId} = ${user.id} and ${progress.completedAt} is not null))`.mapWith(Number),
  }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
    .leftJoin(organisations, eq(organisations.id, courses.organisationId)).orderBy(asc(courses.createdAt)));
});
