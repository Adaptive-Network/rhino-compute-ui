// The connection to Stripe. People pay on Stripe's own page, so no card number ever reaches this app.
import { and, eq } from "drizzle-orm";
import Stripe from "stripe";
import { addTopUp, correctTopUp, creditSettings } from "../compute/credit";
import { useDb } from "../db/index";
import { payments } from "../db/schema";
import type { User } from "./access";

export function useStripe() {
  const settings = creditSettings();
  if (!settings) throw createError({ statusCode: 503, statusMessage: "Payments aren't set up. Missing: STRIPE_SECRET_KEY" });
  // Only for the stand-in, see scripts/fake-stripe.mjs. A real key must never go anywhere but to Stripe.
  const local = settings.key === "sk_test_local" ? new URL("http://localhost:6700") : null;
  return { ...settings, stripe: new Stripe(settings.key, local ? { host: local.hostname, port: Number(local.port), protocol: "http" } : {}) };
}

/** Gives the address of Stripe's page for this top-up. */
// @lat: [[credit#Credit#Top-ups]]
export async function startTopUp(user: User, dollars: number, origin: string) {
  const { stripe, isLive } = useStripe();
  const db = await useDb();
  const [payment] = await db.insert(payments).values({ userId: user.id, cents: dollars * 100, isLive }).returning();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: payment!.cents, product_data: { name: "Credit for runs" } } }],
    ...(user.email && { customer_email: user.email }),
    client_reference_id: payment!.id,
    success_url: `${origin}/credit?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/credit`,
  }, { idempotencyKey: payment!.id });
  await db.update(payments).set({ sessionId: session.id }).where(eq(payments.id, payment!.id));
  return session.url!;
}

/**
 * Adds the credit of a checkout, if it was paid. Stripe's word counts and not the caller's, so this asks. Both the webhook
 * and the page that someone comes back to call it: the webhook can be late, and the page may never open.
 */
// @lat: [[credit#Credit#Top-ups]]
export async function finishTopUp(sessionId: string, userId?: string) {
  const { stripe, isLive } = useStripe();
  const db = await useDb();
  const [payment] = await db.select().from(payments).where(and(eq(payments.sessionId, sessionId), eq(payments.isLive, isLive), userId === undefined ? undefined : eq(payments.userId, userId)));
  if (!payment) return null;
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.latest_charge"] });
  if (session.payment_status === "paid") {
    const intent = session.payment_intent as Stripe.PaymentIntent | null;
    await addTopUp(payment.id, intent?.id ?? null, (intent?.latest_charge as Stripe.Charge | null)?.amount_refunded);
    return "paid";
  }
  if (session.status === "expired") await db.update(payments).set({ status: "expired" }).where(and(eq(payments.id, payment.id), eq(payments.status, "open")));
  return session.status === "expired" ? "expired" : "open";
}

const idOf = (value: string | { id: string } | null) => (typeof value === "string" ? value : value?.id);

/** Checks that an event is from Stripe, then does what it means for credit. An error makes Stripe send it again later. */
// @lat: [[credit#Credit#Top-ups]]
export async function handleStripeEvent(body: string, signature: string) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw createError({ statusCode: 503, statusMessage: "Payments aren't set up. Missing: STRIPE_WEBHOOK_SECRET" });
  const { stripe, isLive } = useStripe();
  let stripeEvent: Stripe.Event;
  try {
    stripeEvent = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "The signature is wrong" });
  }
  if (stripeEvent.livemode !== isLive) return;
  switch (stripeEvent.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.expired":
      await finishTopUp(stripeEvent.data.object.id);
      break;
    case "charge.refunded": {
      const { payment_intent, amount_refunded } = stripeEvent.data.object;
      const id = idOf(payment_intent);
      if (id) await correctTopUp(id, "refund", amount_refunded);
      break;
    }
    case "charge.dispute.funds_withdrawn":
    case "charge.dispute.funds_reinstated": {
      const { payment_intent, amount } = stripeEvent.data.object;
      const id = idOf(payment_intent);
      if (id) await correctTopUp(id, stripeEvent.type === "charge.dispute.funds_withdrawn" ? "dispute" : "dispute_won", amount);
      break;
    }
  }
}
