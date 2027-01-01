/** Makes a new join link, which ends the old one, or turns it off. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  return setJoinLink(event, uuidParam(event), toBoolean((await readObject(event)).isOn));
});
