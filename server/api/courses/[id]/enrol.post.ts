import { eq, sql } from "drizzle-orm";

/** Joins a course. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const courseId = uuidParam(event);
  const mayJoin = (await accessOf(event)).courses_join.includes(courseId);
  await asUser(event, async (db) => {
    const [course] = await db.select({ isPublished: tables.courses.isPublished, isOpen: tables.courses.isOpen, includedRuns: tables.courses.includedRuns, isTutor: sql<boolean>`${tutoredBy()}` }).from(tables.courses).where(eq(tables.courses.id, courseId));
    if (!course) throw notFound("Course");
    if (!mayJoin) throw forbidden(course.isPublished ? (course.isOpen ? "Only students can join courses" : "Students join this course through a cohort") : "This course isn't published");
    if (course.isTutor) throw conflict("You are a tutor in this course, so you can't take it as well");
    await db.insert(tables.enrolments).values({ courseId, userId: user.id, includedRuns: course.includedRuns }).onConflictDoNothing();
  });
  return { enrolled: true };
});
