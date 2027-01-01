import { and, desc, eq } from "drizzle-orm";
import { pathTo, stepState, stepsIn } from "#shared/courses";

/** A step with its place in the course. Its setup is only for who may change it. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { definitionId, solutionId, organisationId, dailyRuns: _limit, includedRuns: _included, courseInstructorId: _instructor, cohort: _cohort, isStaff, position: _, createdAt: __, updatedAt: ___, instructions: all, ...step } = await openStep(event, uuidParam(event));
  const instructions = definitionId ? all : [];
  /** To tell what a student added from what they got. */
  const startNodeIds = instructions.length ? await startNodes(step.id) : [];
  const { progress, runs, definitions } = tables;
  return asUser(event, async (db) => {
    const [mark] = await db.select({ completedAt: progress.completedAt }).from(progress).where(and(eq(progress.stepId, step.id), eq(progress.userId, user.id)));
    const [run] = await db.select({ id: runs.id }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
      .where(and(eq(definitions.stepId, step.id), eq(definitions.learnerId, user.id), eq(runs.status, "succeeded"))).orderBy(desc(runs.createdAt)).limit(1);
    const tree = await courseTree(db, step.courseId);
    const path = pathTo(tree, step.id);
    return {
      ...step, chapter: path.find((item) => item.kind === "chapter")?.title ?? null, lesson: path.at(-2)!.title, hasEditor: !!definitionId, state: stepState(mark), hasRun: !!run, instructions, startNodeIds,
      /** Of the whole course, so that the last one of a lesson leads to the next lesson. */
      steps: stepsIn(tree).map(({ id, title, lessonId }) => ({ id, title, lessonId })),
      /** Whether the user can see what differs from a finished version. */
      canCompare: isStaff && !!solutionId,
      setup: step.isTaught ? { definitionId, solutionId, organisationId } : null,
    };
  });
});
