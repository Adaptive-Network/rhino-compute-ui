import { createHash, timingSafeEqual } from "node:crypto";

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Vercel calls this every day, see `schedules` in vercel.json. It has no user: the secret proves who it is from. */
export default defineEventHandler(async (event) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw createError({ statusCode: 503, statusMessage: "The daily clean-up isn't set up. Missing: CRON_SECRET" });
  if (!timingSafeEqual(hash(getHeader(event, "authorization") ?? ""), hash(`Bearer ${secret}`))) throw createError({ statusCode: 401, statusMessage: "Wrong secret" });
  const { failed, ...done } = await dailyCleanUp();
  console.log("Daily clean-up", { ...done, failed });
  // So that it shows up as failed in Vercel too. What didn't work is tried again tomorrow.
  if (failed.length) throw createError({ statusCode: 500, statusMessage: `Couldn't do everything: ${failed.join(", ")}` });
  return done;
});
