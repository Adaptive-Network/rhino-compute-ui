// Where runs go. Read from process.env, because workflow steps can't use Nuxt's runtime config.

import { hasBlobStore } from "./files.ts";

export type ComputeTarget = "vercel" | "local";

/** `local` sends runs to a Rhino.Compute that you started yourself; `vercel` starts one in a sandbox for each run. */
export const computeTarget = (): ComputeTarget => (process.env.LOCAL_COMPUTE_URL ? "local" : "vercel");

/** The settings that are still missing before anything can run. */
export function missingSettings(): string[] {
  if (computeTarget() === "local") return process.env.VERCEL ? ["LOCAL_COMPUTE_URL can't be used on Vercel"] : [];
  const missing = ["CORE_HOUR_BILLING_TOKEN", "BASE_IMAGE"].filter((name) => !process.env[name]);
  if (process.env.VERCEL && !hasBlobStore()) missing.push("BLOB_STORE_ID");
  // On Vercel, the token comes with each request.
  if (!process.env.VERCEL && !process.env.VERCEL_OIDC_TOKEN) missing.push("VERCEL_OIDC_TOKEN");
  return missing;
}
