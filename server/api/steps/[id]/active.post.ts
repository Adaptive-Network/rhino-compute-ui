/** Adds time that the student worked on a step. The page sends this while it is in use. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const step = await openStep(event, uuidParam(event));
  const { seconds } = await readObject(event);
  if (typeof seconds !== "number" || !(seconds >= 0)) throw invalid("Seconds must be a number");
  // An instructor who tries their own step isn't a student of it.
  if (step.isEnrolled) await asUser(event, (db) => addActiveTime(db, step.id, user.id, seconds));
  return { id: step.id };
});
