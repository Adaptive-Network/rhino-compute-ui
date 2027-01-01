/** Opens a lesson: notes that the student started, and gives the definition that they work in, if it has an editor. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const lesson = await openLesson(event, uuidParam(event));
  const definitionId = await startWork(lesson.id, user.id);
  // An instructor who tries their own lesson isn't a student of it.
  if (lesson.isEnrolled) await asUser(event, (db) => db.insert(tables.progress).values({ lessonId: lesson.id, userId: user.id }).onConflictDoNothing());
  return { definitionId };
});
