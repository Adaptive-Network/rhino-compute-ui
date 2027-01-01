export default defineEventHandler(async (event) => {
  requireUser(event);
  await removeCohortInstructor(event, uuidParam(event), toText((await readObject(event)).userId, 200));
  return { deleted: true };
});
