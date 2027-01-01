import { and, asc, eq, sql } from "drizzle-orm";

/** The courses that the user can see: published ones, and those that they teach. */
export default defineEventHandler((event) => {
  const user = requireUser(event);
  const { courses, organisations, lessons, enrolments, progress } = tables;
  const inCourse = sql`select count(*) from ${lessons} where ${lessons.courseId} = ${courses.id}`;
  return asUser(event, (db) => db.select({
    id: courses.id,
    title: courses.title,
    description: courses.description,
    isPublished: courses.isPublished,
    organisation: organisations.name,
    isTaught: sql<boolean>`${taughtBy(user)}`,
    isEnrolled: sql<boolean>`${enrolments.userId} is not null`,
    lessonCount: sql`(${inCourse})`.mapWith(Number),
    doneCount: sql`(${inCourse} and ${lessons.id} in (select ${progress.lessonId} from ${progress} where ${progress.userId} = ${user.id} and ${progress.completedAt} is not null))`.mapWith(Number),
  }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
    .leftJoin(organisations, eq(organisations.id, courses.organisationId)).orderBy(asc(courses.createdAt)));
});
