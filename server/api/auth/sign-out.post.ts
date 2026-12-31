export default defineEventHandler(async (event) => {
  const settings = authSettings();
  if (settings) await askNeonAuth(event, settings, "sign-out", {});
  return { signedOut: true };
});
