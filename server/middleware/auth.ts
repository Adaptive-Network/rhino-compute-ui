import { createHash, timingSafeEqual } from "node:crypto";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** One shared password (any user name), because a run costs money. Without one, a deployed app refuses everything. */
// @lat: [[architecture#Architecture#Access]]
export default defineEventHandler((event) => {
  // The workflow engine calls these itself, and checks its own signature.
  if (event.path.startsWith("/.well-known/workflow/")) return;

  // Browsers send the password along with requests from other sites too, so those may not change anything.
  if (!["GET", "HEAD"].includes(event.method) && getHeader(event, "sec-fetch-site") === "cross-site")
    throw createError({ statusCode: 403, statusMessage: "Cross-site request" });

  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (process.env.VERCEL) throw createError({ statusCode: 503, statusMessage: "Set APP_PASSWORD in the Vercel project first" });
    return;
  }
  const [scheme, credentials = ""] = (getHeader(event, "authorization") ?? "").split(" ");
  const given = scheme?.toLowerCase() === "basic" ? Buffer.from(credentials, "base64").toString().split(":").slice(1).join(":") : "";
  if (timingSafeEqual(digest(given), digest(password))) return;
  setHeader(event, "WWW-Authenticate", 'Basic realm="Rhino Compute", charset="UTF-8"');
  throw createError({ statusCode: 401, statusMessage: "Password needed" });
});
