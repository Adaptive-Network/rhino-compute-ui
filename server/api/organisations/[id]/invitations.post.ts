import { isAllowed } from "../../../utils/access";

/** Invites an address, or changes the role of an invitation that is still open. They find it after signing in. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const body = await readObject(event);
  const email = toEmail(body.email);
  const invitation = await invite(event, uuidParam(event), email, toOrganisationRoles(body.role));
  return { ...invitation, canSignIn: (await whoCanSignIn([email]))(email) };
});
