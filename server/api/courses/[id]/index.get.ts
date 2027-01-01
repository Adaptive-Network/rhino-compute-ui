import { and, eq, sql } from "drizzle-orm";
import { lessonState } from "#shared/courses";

/** A course with its lessons, and how far the user is. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const id = uuidParam(event);
  const { courses, organisations, lessons, enrolments, progress } = tables;
  return asUser(event, async (db) => {
    const [course] = await db.select({
      id: courses.id, title: courses.title, description: courses.description, isPublished: courses.isPublished,
      isTaught: sql<boolean>`${taughtBy(user)}`, isEnrolled: sql<boolean>`${enrolments.userId} is not null`, organisation: organisations.name, canJoin: sql<boolean>`${openTo()}`,
    }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
      .leftJoin(organisations, eq(organisations.id, courses.organisationId)).where(eq(courses.id, id));
    if (!course) throw notFound("Course");
    const mine = await db.select({ lessonId: progress.lessonId, completedAt: progress.completedAt }).from(progress)
      .innerJoin(lessons, eq(lessons.id, progress.lessonId)).where(and(eq(progress.userId, user.id), eq(lessons.courseId, id)));
    const list = await lessonsOf(db, id);
    return { ...course, lessons: list.map((lesson) => ({ ...lesson, state: lessonState(mine.find((item) => item.lessonId === lesson.id)) })) };
  });
});
