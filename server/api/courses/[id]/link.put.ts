/** Makes a new invite link, which ends the old one, or turns it off. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  return setCourseLink(event, uuidParam(event), toBoolean((await readObject(event)).isOn));
});
