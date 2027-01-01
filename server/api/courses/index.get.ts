import { and, asc, eq, or, sql } from "drizzle-orm";

/** The courses that the user can see: published ones, and those that they teach. */
export default defineEventHandler((event) => {
  const user = requireUser(event);
  const { courses, lessons, steps, enrolments, progress } = tables;
  const inCourse = sql`select count(*) from ${steps} join ${lessons} on ${lessons.id} = ${steps.lessonId} where ${lessons.courseId} = ${courses.id}`;
  return asUser(event, (db) => db.select({
    id: courses.id,
    title: courses.title,
    description: courses.description,
    isPublished: courses.isPublished,
    isTaught: sql<boolean>`${taughtBy(user)}`,
    isEnrolled: sql<boolean>`${enrolments.userId} is not null`,
    lessonCount: sql`(select count(*) from ${lessons} where ${lessons.courseId} = ${courses.id})`.mapWith(Number),
    stepCount: sql`(${inCourse})`.mapWith(Number),
    doneCount: sql`(${inCourse} and ${steps.id} in (select ${progress.stepId} from ${progress} where ${progress.userId} = ${user.id} and ${progress.completedAt} is not null))`.mapWith(Number),
  }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
    .where(or(courses.isPublished, taughtBy(user))).orderBy(asc(courses.createdAt)));
});
