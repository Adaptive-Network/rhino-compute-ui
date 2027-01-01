import { and, eq } from "drizzle-orm";

/** Changes only what is in the body. `lessonIds` is the new order of all lessons. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  const body = await readObject(event);
  const { courses, lessons } = tables;
  await asUser(event, async (db) => {
    await db.update(courses).set({
      ...(body.title !== undefined && { title: toName(body.title) }),
      ...(body.description !== undefined && { description: toText(body.description, 2000) }),
      ...(body.isPublished !== undefined && { isPublished: toBoolean(body.isPublished) }),
      updatedAt: new Date(),
    }).where(and(eq(courses.id, id), taughtBy(requireUser(event))));
    if (body.lessonIds === undefined) return;
    const ids = (await lessonsOf(db, id)).map((lesson) => lesson.id);
    const order = body.lessonIds;
    if (!Array.isArray(order) || order.length !== ids.length || ids.some((lesson) => !order.includes(lesson))) throw createError({ statusCode: 409, statusMessage: "The lessons were changed somewhere else" });
    for (const [position, lesson] of order.entries()) await db.update(lessons).set({ position }).where(eq(lessons.id, lesson));
  });
  return { id };
});
