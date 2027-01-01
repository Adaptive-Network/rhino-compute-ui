import { and, eq } from "drizzle-orm";

/** Marks a step as done, or not done after all. */
// @lat: [[courses#Courses#Progress]]
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const step = await openStep(event, uuidParam(event));
  if (!step.isEnrolled) throw forbidden("Only students of this course have progress");
  const isDone = toBoolean((await readObject(event)).isDone);
  const { progress, runs, definitions } = tables;
  await asUser(event, async (db) => {
    if (isDone && step.needsRun) {
      const [run] = await db.select({ id: runs.id }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
        .where(and(eq(definitions.stepId, step.id), eq(definitions.learnerId, user.id), eq(runs.status, "succeeded"))).limit(1);
      if (!run) throw createError({ statusCode: 409, statusMessage: "Run your definition first" });
    }
    const completedAt = isDone ? new Date() : null;
    await db.insert(progress).values({ stepId: step.id, userId: user.id, completedAt }).onConflictDoUpdate({ target: [progress.stepId, progress.userId], set: { completedAt } });
  });
  return { isDone };
});
