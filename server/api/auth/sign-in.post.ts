export default defineEventHandler(async (event) => {
  const { email, code } = await readObject(event);
  const settings = authSettings();
  if (!settings) throw invalid("This app runs without accounts");
  if (typeof email !== "string" || typeof code !== "string") throw invalid("Enter the code from the email");
  // Without this, anyone could make themselves an account that then can't open anything.
  if (!isAllowed(email)) throw createError({ statusCode: 403, statusMessage: "This address isn't on the list of people who can use this app" });
  await askNeonAuth(event, settings, "sign-in/email-otp", { email: email.trim(), otp: code });
  return { signedIn: true };
});
