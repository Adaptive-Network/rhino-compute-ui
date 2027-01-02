/** Takes someone's access away, or gives it back, for admins. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const { email, isBlocked } = await readObject(event);
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins can change this");
  await setBlocked(toEmail(email), toBoolean(isBlocked));
  return { saved: true };
});
