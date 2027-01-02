import { and, eq } from "drizzle-orm";

/** Runs the definition as it was last saved. */
export default defineEventHandler(async (event) => {
  const [definition] = await asUser(event, (db) => db.select().from(tables.definitions).where(and(eq(tables.definitions.id, uuidParam(event)), editableBy(db, requireUser(event)))));
  if (!definition) throw notFound("Definition");
  // The workspace is the instructor's, so not after they closed the course.
  const step = definition.stepId ? await openStep(event, definition.stepId) : null;
  if (step) checkCohortRuns(step.cohort);
  if (definition.document.meta.language === "ghz") throw invalid("Grasshopper 2 definitions can't be run yet: the converter only writes Grasshopper 1 files");
  return startRun(event, { kind: "solve", definitionId: definition.id, workspaceId: definition.workspaceId, document: definition.document, revision: definition.revision },
    async (db) => {
      if (!step || step.dailyRuns === null) return null;
      const { id } = requireUser(event);
      await checkDailyRuns(db, step.courseId, id, step.dailyRuns);
      return payerOf(db, step, id);
    });
});
