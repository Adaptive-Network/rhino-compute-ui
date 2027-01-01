/** Adds people to the class list. They join by themselves. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  return addToClassList(event, uuidParam(event), toClassmates((await readObject(event)).people));
});
