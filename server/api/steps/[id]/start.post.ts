/** Opens a step: notes that the student started, and gives the definition that they work in, if it has an editor. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const step = await openStep(event, uuidParam(event));
  const definitionId = await startWork(step.id, user.id);
  // An instructor who tries their own step isn't a student of it.
  if (step.isEnrolled) await asUser(event, (db) => db.insert(tables.progress).values({ stepId: step.id, userId: user.id }).onConflictDoNothing());
  return { definitionId };
});
