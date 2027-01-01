import { and, eq, or, sql } from "drizzle-orm";

/** A course with what is in it, and how far the user is. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const id = uuidParam(event);
  const { courses, lessons, steps, enrolments, progress } = tables;
  return asUser(event, async (db) => {
    const [course] = await db.select({
      id: courses.id, title: courses.title, description: courses.description, isPublished: courses.isPublished, dailyRuns: courses.dailyRuns,
      isTaught: sql<boolean>`${taughtBy(user)}`, isEnrolled: sql<boolean>`${enrolments.userId} is not null`,
    }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
      .where(and(eq(courses.id, id), or(courses.isPublished, taughtBy(user))));
    if (!course) throw notFound("Course");
    const mine = await db.select({ stepId: progress.stepId, completedAt: progress.completedAt }).from(progress)
      .innerJoin(steps, eq(steps.id, progress.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(and(eq(progress.userId, user.id), eq(lessons.courseId, id)));
    return { ...course, tree: await courseTree(db, id, mine) };
  });
});
