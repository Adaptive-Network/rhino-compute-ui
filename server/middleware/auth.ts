// Without a user, only these answer: signing in itself, the icons of that page, Stripe, whose
// requests are signed, and the daily clean-up, which checks the secret that Vercel sends along.
const PUBLIC = ["/api/auth/", "/api/_nuxt_icon/", "/api/stripe/webhook", "/api/clean-up"];

/** These answer visitors too, and know who is asking if they have signed in: see server/utils/joining.ts and beta.ts. */
const FOR_VISITORS = ["/api/library", "/api/join/", "/api/beta"];

/** Finds out who is asking. Pages and scripts are public, because they hold no data. */
// @lat: [[architecture#Architecture#Access]]
export default defineEventHandler(async (event) => {
  // The workflow engine calls its own routes, and checks its own signature.
  if (event.path.startsWith("/.well-known/workflow/")) return;

  // Browsers can send cookies along with requests from other sites too, so those may not change anything.
  if (!["GET", "HEAD"].includes(event.method) && getHeader(event, "sec-fetch-site") === "cross-site")
    throw createError({ statusCode: 403, statusMessage: "Cross-site request" });

  if (!event.path.startsWith("/api/") || PUBLIC.some((path) => event.path.startsWith(path))) return;

  event.context.checkedAt = Date.now();
  const settings = authSettings();
  if (!settings) event.context.user = await ensureUser(LOCAL_USER);
  else {
    const session = await readSession(event, settings);
    // Neon lets anyone sign up, with addresses that aren't theirs too. So check both here, on every request.
    if (session?.emailVerified && (await hasAccess(session.email))) event.context.user = await ensureUser({ id: session.id, email: session.email });
  }
  if (!FOR_VISITORS.some((path) => event.path.startsWith(path))) requireUser(event);
});
