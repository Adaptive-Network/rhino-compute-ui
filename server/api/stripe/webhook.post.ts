/** Stripe says here that something was paid or refunded. It has no user: the signature proves who it is from. */
export default defineEventHandler(async (event) => {
  // The signature is over the exact text, so this can't be parsed first.
  await handleStripeEvent((await readRawBody(event)) ?? "", getHeader(event, "stripe-signature") ?? "");
  return { received: true };
});
