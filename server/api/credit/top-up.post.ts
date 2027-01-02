import { TOP_UPS } from "#shared/credit";

/** Starts a top-up, and says where to pay it. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { dollars } = await readObject(event);
  if (!(TOP_UPS as readonly unknown[]).includes(dollars)) throw invalid(`Choose ${TOP_UPS.map((amount) => `$${amount}`).join(", ")}`);
  return { url: await startTopUp(user, dollars as number, getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin) };
});
