/** Emails a code to sign in with. Neon creates the account when that code is used for the first time. */
export default defineEventHandler(async (event) => {
  const { email } = await readObject(event);
  const settings = authSettings();
  if (!settings) throw invalid("This app runs without accounts");
  if (typeof email !== "string" || !email.includes("@")) throw invalid("Enter an email address");
  await checkMayEnter(email);
  await askNeonAuth(event, settings, "email-otp/send-verification-otp", { email: email.trim(), type: "sign-in" });
  return { sent: true };
});
