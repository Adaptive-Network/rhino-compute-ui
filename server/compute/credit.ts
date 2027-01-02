// What users have paid in advance, and what their runs take from it. Only the server itself writes here: `app_user` has
// no grant for it, so no query of a user can give them credit.
import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { HOLD_MICROS, MICROS, chargeMicros } from "../../shared/credit.ts";
import { type Db, useDb } from "../db/index.ts";
import { creditEntries, payments, sandboxes, users, workspaces } from "../db/schema.ts";
import { SHARED } from "./sandbox.ts";

/** Null while there is no key for Stripe. Nobody needs credit then, and nothing is charged. */
// @lat: [[credit#Credit#Switching it on]]
export function creditSettings() {
  const { STRIPE_SECRET_KEY: key, CREDIT_MARGIN_PERCENT: margin = "0" } = process.env;
  if (!key) return null;
  const marginPercent = Number(margin);
  if (!margin.trim() || !(marginPercent >= 0 && marginPercent <= 1000)) throw new Error("CREDIT_MARGIN_PERCENT must be a number from 0 to 1000");
  return { key, isLive: /^(sk|rk)_live_/.test(key), marginPercent };
}

/** Admins run on the account of whoever runs the app, which is theirs. */
const isFree = (roles: string[]) => roles.includes("admin");

export async function balanceOf(db: Db, userId: string, isLive: boolean) {
  const [row] = await db.select({ micros: sql`coalesce(sum(${creditEntries.micros}), 0)`.mapWith(Number) }).from(creditEntries).where(and(eq(creditEntries.userId, userId), eq(creditEntries.isLive, isLive)));
  return row!.micros;
}

/** Sets some credit of who pays aside for a run, before it starts. False if there isn't enough. */
// @lat: [[credit#Credit#What a run takes]]
export async function holdCredit(payerId: string, runId: string) {
  const settings = creditSettings();
  if (!settings) return true;
  const { isLive, marginPercent } = settings;
  return (await useDb()).transaction(async (tx) => {
    const [payer] = await tx.select({ roles: users.roles }).from(users).where(eq(users.id, payerId));
    if (isFree(payer?.roles ?? [])) return true;
    // One after the other, so that several at once can't all spend the same credit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`credit ${payerId}`}, 0))`);
    if ((await balanceOf(tx, payerId, isLive)) < HOLD_MICROS) return false;
    await tx.insert(creditEntries).values({ userId: payerId, kind: "run", micros: -HOLD_MICROS, runId, isLive, marginPercent, isSettled: false });
    return true;
  });
}

/**
 * Puts what these runs cost in the place of their holds. Works it out anew each time, so calling it again, or once Vercel
 * reports more, is fine. `hasEnded` also releases the hold of a run that never got a sandbox. Runs without a hold are free.
 */
// @lat: [[credit#Credit#What a run takes]]
export async function settleRuns(runIds: string[], hasEnded = false) {
  if (!runIds.length) return;
  const db = await useDb();
  const held = await db.select().from(creditEntries).where(and(inArray(creditEntries.runId, runIds), eq(creditEntries.kind, "run")));
  for (const entry of held) {
    const used = await db.select({ userId: sandboxes.userId, ownerId: workspaces.ownerId, ownerRoles: users.roles, isFinal: sandboxes.isFinal, usd: sql`${sandboxes.vercelUsd} + ${sandboxes.rhinoUsd}`.mapWith(Number) })
      .from(sandboxes).leftJoin(workspaces, eq(workspaces.id, sandboxes.workspaceId)).leftJoin(users, eq(users.id, workspaces.ownerId))
      .where(and(eq(sandboxes.runId, entry.runId!), ne(sandboxes.workspaceId, SHARED)));
    const sum = (list: typeof used) => -chargeMicros(list.reduce((total, { usd }) => total + usd, 0), entry.marginPercent);

    // The sandbox of the run itself has the user. Those that built a snapshot have none, and are the owner's.
    const own = used.filter(({ userId }) => userId);
    if (own.length ? own.every(({ isFinal }) => isFinal) : hasEnded) await db.update(creditEntries).set({ micros: sum(own), isSettled: true }).where(eq(creditEntries.id, entry.id));
    const built = used.filter(({ userId, isFinal }) => !userId && isFinal);
    const owner = built.find(({ ownerId }) => ownerId);
    if (owner && !isFree(owner.ownerRoles ?? []))
      await db.insert(creditEntries).values({ userId: owner.ownerId!, kind: "snapshot", micros: sum(built), runId: entry.runId, isLive: entry.isLive, marginPercent: entry.marginPercent })
        .onConflictDoUpdate({ target: [creditEntries.runId, creditEntries.kind], set: { micros: sql`excluded.micros` } });
  }
}

const CENT = MICROS / 100;

/** Adds what was paid, once, however often Stripe says so. `refundedCents` is what of it went back already. */
// @lat: [[credit#Credit#Top-ups]]
export async function addTopUp(paymentId: string, paymentIntentId: string | null, refundedCents = 0) {
  await (await useDb()).transaction(async (tx) => {
    const [payment] = await tx.update(payments).set({ status: "paid", paymentIntentId, paidAt: sql`coalesce(${payments.paidAt}, now())` }).where(eq(payments.id, paymentId)).returning();
    if (!payment) throw new Error(`Payment ${paymentId} is unknown`);
    const entry = { userId: payment.userId, paymentId, isLive: payment.isLive };
    await tx.insert(creditEntries).values({ ...entry, kind: "top_up", micros: payment.cents * CENT }).onConflictDoNothing();
    if (refundedCents) await addRefund(tx, entry, refundedCents);
  });
}

/** Stripe gives the total that was refunded so far. Older news can arrive later, so the most counts. */
const addRefund = (db: Db, entry: { userId: string; paymentId: string; isLive: boolean }, cents: number) =>
  db.insert(creditEntries).values({ ...entry, kind: "refund", micros: -cents * CENT })
    .onConflictDoUpdate({ target: [creditEntries.paymentId, creditEntries.kind], set: { micros: sql`least(${creditEntries.micros}, excluded.micros)` } });

/** Takes credit back, or returns it after a dispute was won. Payments that aren't top-ups of this app are ignored. */
// @lat: [[credit#Credit#Refunds and disputes]]
export async function correctTopUp(paymentIntentId: string, kind: "refund" | "dispute" | "dispute_won", cents: number) {
  const db = await useDb();
  const [payment] = await db.select().from(payments).where(and(eq(payments.paymentIntentId, paymentIntentId), isNotNull(payments.paidAt)));
  if (!payment) return;
  const entry = { userId: payment.userId, paymentId: payment.id, isLive: payment.isLive };
  if (kind === "refund") await addRefund(db, entry, cents);
  else await db.insert(creditEntries).values({ ...entry, kind, micros: (kind === "dispute" ? -cents : cents) * CENT }).onConflictDoNothing();
}
