import { eq, sql } from "drizzle-orm";

/** Adds a lesson at the end. */
export default defineEventHandler(async (event) => {
  const { id: courseId } = await taughtCourse(event, uuidParam(event));
  const title = toName((await readObject(event)).title);
  const { lessons } = tables;
  return asUser(event, async (db) => {
    const [last] = await db.select({ position: sql`coalesce(max(${lessons.position}), -1)`.mapWith(Number) }).from(lessons).where(eq(lessons.courseId, courseId));
    const [lesson] = await db.insert(lessons).values({ courseId, title, position: last!.position + 1 }).returning({ id: lessons.id });
    return lesson;
  });
});
