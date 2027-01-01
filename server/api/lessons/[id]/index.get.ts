import { and, desc, eq } from "drizzle-orm";
import { lessonState } from "#shared/courses";

/** A lesson with its place in the course. Its setup is only for who may change it. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { definitionId, solutionId, position: _, createdAt: __, updatedAt: ___, ...lesson } = await openLesson(event, uuidParam(event));
  const { progress, runs, definitions } = tables;
  return asUser(event, async (db) => {
    const [step] = await db.select({ completedAt: progress.completedAt }).from(progress).where(and(eq(progress.lessonId, lesson.id), eq(progress.userId, user.id)));
    const [run] = await db.select({ id: runs.id }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
      .where(and(eq(definitions.lessonId, lesson.id), eq(definitions.learnerId, user.id), eq(runs.status, "succeeded"))).orderBy(desc(runs.createdAt)).limit(1);
    return {
      ...lesson, hasEditor: !!definitionId, state: lessonState(step), hasRun: !!run,
      lessons: (await lessonsOf(db, lesson.courseId)).map(({ id, title }) => ({ id, title })),
      setup: lesson.isTaught ? { definitionId, solutionId } : null,
    };
  });
});
