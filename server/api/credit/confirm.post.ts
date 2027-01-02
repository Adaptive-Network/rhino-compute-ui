/** For who comes back from Stripe's page: adds the credit at once, if Stripe says that it was paid. */
export default defineEventHandler(async (event) => {
  const { sessionId } = await readObject(event);
  const status = await finishTopUp(toText(sessionId, 200), requireUser(event).id);
  if (!status) throw notFound("Payment");
  return { status };
});
