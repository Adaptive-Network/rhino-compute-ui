export default defineEventHandler(async (event) => {
  requireUser(event);
  await addCohortInstructor(event, uuidParam(event), toEmail((await readObject(event)).email));
  return { added: true };
});
