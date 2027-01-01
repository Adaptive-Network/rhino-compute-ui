import { and, eq } from "drizzle-orm";

/** Marks a lesson as done, or not done after all. */
// @lat: [[courses#Courses#Progress]]
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const lesson = await openLesson(event, uuidParam(event));
  if (!lesson.isEnrolled) throw forbidden("Only students of this course have progress");
  const isDone = toBoolean((await readObject(event)).isDone);
  const { progress, runs, definitions } = tables;
  await asUser(event, async (db) => {
    if (isDone && lesson.needsRun) {
      const [run] = await db.select({ id: runs.id }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
        .where(and(eq(definitions.lessonId, lesson.id), eq(definitions.learnerId, user.id), eq(runs.status, "succeeded"))).limit(1);
      if (!run) throw createError({ statusCode: 409, statusMessage: "Run your definition first" });
    }
    const completedAt = isDone ? new Date() : null;
    await db.insert(progress).values({ lessonId: lesson.id, userId: user.id, completedAt }).onConflictDoUpdate({ target: [progress.lessonId, progress.userId], set: { completedAt } });
  });
  return { isDone };
});
