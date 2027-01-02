/** Takes one student out of the course. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await removeStudent(event, uuidParam(event), String((await readObject(event)).userId));
  return { deleted: true };
});
