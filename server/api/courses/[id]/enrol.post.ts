import { and, eq } from "drizzle-orm";
import { canLearn } from "#shared/roles";

/** Joins a course. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  if (!canLearn(user.roles)) throw forbidden("Only students can join courses");
  const courseId = uuidParam(event);
  await asUser(event, async (db) => {
    const [course] = await db.select({ id: tables.courses.id }).from(tables.courses).where(and(eq(tables.courses.id, courseId), eq(tables.courses.isPublished, true)));
    if (!course) throw notFound("Course");
    await db.insert(tables.enrolments).values({ courseId, userId: user.id }).onConflictDoNothing();
  });
  return { enrolled: true };
});
