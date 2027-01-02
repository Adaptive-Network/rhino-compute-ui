export default defineEventHandler(async (event) => {
  const { email, code } = await readObject(event);
  const settings = authSettings();
  if (!settings) throw invalid("This app runs without accounts");
  if (typeof email !== "string" || typeof code !== "string") throw invalid("Enter the code from the email");
  // Without this, anyone could make themselves an account that then can't open anything.
  await checkMayEnter(email);
  await askNeonAuth(event, settings, "sign-in/email-otp", { email: email.trim(), otp: code });
  // Only now, because the code shows that the address is theirs.
  await register(email);
  return { signedIn: true };
});
