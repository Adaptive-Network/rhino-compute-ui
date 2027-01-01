/** Takes one person off the class list, and out of the course. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  await removeFromClassList(event, uuidParam(event), toEmail((await readObject(event)).email));
  return { deleted: true };
});
