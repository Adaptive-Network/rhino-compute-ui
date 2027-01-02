import { type ChildProcess, spawn } from "node:child_process";
import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { addTopUp, balanceOf, correctTopUp, creditSettings, holdCredit, settleRuns } from "../server/compute/credit";
import { type SandboxRecord, SHARED } from "../server/compute/sandbox";
import { retireSandbox } from "../server/compute/usage";
import { type Db, useDb } from "../server/db/index";
import { creditEntries, payments, sandboxes, users, workspaces } from "../server/db/schema";
import { asUser } from "../server/utils/access";
import { HOLD_MICROS, MICROS, chargeMicros } from "../shared/credit";

vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
const { finishTopUp, handleStripeEvent, startTopUp } = await import("../server/utils/stripe");

const as = <T>(id: string, work: (db: Db) => Promise<T>) => asUser({ context: { user: { id, email: null, roles: ["student"] } } } as unknown as H3Event, work);
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const balance = async (id: string, isLive = false) => balanceOf(await useDb(), id, isLive);
const pay = async (userId: string, dollars: number, isLive = false) => {
  const [payment] = await (await useDb()).insert(payments).values({ userId, cents: dollars * 100, isLive }).returning();
  await addTopUp(payment!.id, `pi_${payment!.id}`);
  return payment!.id;
};
let count = 0;
const newUser = async (...roles: ("student" | "admin")[]) => {
  const id = `user-${count++}`;
  const db = await useDb();
  await db.insert(users).values({ id, roles });
  await db.insert(workspaces).values({ id: `ws-${id}`, name: id, ownerId: id });
  return id;
};
/** What the sandbox of a run cost, as the sync writes it. */
const useSandbox = async (runId: string, userId: string | null, workspaceId: string, usd: number, isFinal = true) =>
  (await useDb()).insert(sandboxes).values({ name: crypto.randomUUID(), createdAt: new Date(), workspaceId, userId, runId, region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 0, vercelUsd: usd / 4, rhinoUsd: (usd * 3) / 4, isFinal });

let standIn: ChildProcess;
beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  // Its webhook goes nowhere, because the tests send their own.
  standIn = spawn("node", ["scripts/fake-stripe.mjs"], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, APP_URL: "http://127.0.0.1:1" } });
  await new Promise((resolve) => standIn.stdout!.once("data", resolve));
});
afterAll(() => void standIn.kill());
beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_local";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_local";
  process.env.CREDIT_MARGIN_PERCENT = "20";
});

// @lat: [[tests#Tests#Credit#Off without a key]]
it("charges nobody until there is a key", async () => {
  delete process.env.STRIPE_SECRET_KEY;
  const [user, run] = [await newUser("student"), crypto.randomUUID()];
  expect(creditSettings()).toBeNull();
  expect(await holdCredit(user, run)).toBe(true);
  // Switching it on later doesn't charge for runs from before.
  process.env.STRIPE_SECRET_KEY = "sk_test_local";
  await useSandbox(run, user, `ws-${user}`, 0.01);
  await settleRuns([run], true);
  expect(await balance(user)).toBe(0);
  for (const margin of ["", "-1", "lots", "1001"]) {
    process.env.CREDIT_MARGIN_PERCENT = margin;
    expect(() => creditSettings()).toThrow("CREDIT_MARGIN_PERCENT");
  }
});

// @lat: [[tests#Tests#Credit#Hold, then cost]]
it("sets credit aside for a run, and puts its cost in the place of that", async () => {
  expect(chargeMicros(0.1 + 0.2, 0)).toBe(300_000);
  expect(chargeMicros(0.0000001, 0)).toBe(1);
  const [user, run] = [await newUser("student"), crypto.randomUUID()];
  expect(await holdCredit(user, run)).toBe(false);
  await pay(user, 10);
  expect(await holdCredit(user, run)).toBe(true);
  expect(await balance(user)).toBe(10 * MICROS - HOLD_MICROS);
  // The margin is the one from when it started.
  process.env.CREDIT_MARGIN_PERCENT = "50";
  await useSandbox(run, user, `ws-${user}`, 0.01, false);
  await settleRuns([run], true);
  expect(await balance(user)).toBe(10 * MICROS - HOLD_MICROS);
  await (await useDb()).update(sandboxes).set({ isFinal: true }).where(eq(sandboxes.runId, run));
  for (let i = 0; i < 2; i++) await settleRuns([run]);
  expect(await balance(user)).toBe(10 * MICROS - 12_000);

  // Without a sandbox there is no cost, but only once the run is over.
  const failed = crypto.randomUUID();
  await holdCredit(user, failed);
  await settleRuns([failed]);
  expect(await balance(user)).toBe(10 * MICROS - 12_000 - HOLD_MICROS);
  await settleRuns([failed], true);
  expect(await balance(user)).toBe(10 * MICROS - 12_000);
});

// @lat: [[tests#Tests#Credit#Charged by the sync]]
it("charges a run as soon as its sandbox is recorded", async () => {
  const [user, run] = [await newUser("student"), crypto.randomUUID()];
  await pay(user, 10);
  await holdCredit(user, run);
  const record: SandboxRecord = { name: run, workspaceId: `ws-${user}`, runId: run, userId: user, region: "iad1", vcpus: 1, memoryMb: 1024, activeCpuMs: 3_600_000, createdAt: Date.now(), durationMs: 3_600_000, isStopped: true };
  await retireSandbox(run, { end: async () => record, remove: async () => {}, list: async function* () { yield* []; } });
  expect(10 * MICROS - (await balance(user))).toBe(chargeMicros(0.128 + 0.0212 + 0.6 / 1e6, 20));
});

// @lat: [[tests#Tests#Credit#Many runs at once]]
it("doesn't let several runs at once spend the same credit", async () => {
  const user = await newUser("student");
  const db = await useDb();
  await db.insert(creditEntries).values({ userId: user, kind: "top_up", micros: 3 * HOLD_MICROS + 1, isLive: false });
  const held = await Promise.all(Array.from({ length: 8 }, () => holdCredit(user, crypto.randomUUID())));
  expect(held.filter(Boolean)).toHaveLength(3);
});

// @lat: [[tests#Tests#Credit#Who pays]]
it("charges builds to the workspace's owner, the shared base to nobody, and admins nothing", async () => {
  const [student, owner, admin] = [await newUser("student"), await newUser("student"), await newUser("admin")];
  const [run, adminsRun, inAdmins] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await pay(student, 10);
  await holdCredit(student, run);
  await useSandbox(run, student, `ws-${owner}`, 0.01);
  await useSandbox(run, null, `ws-${owner}`, 0.1);
  await useSandbox(run, null, SHARED, 5);
  for (let i = 0; i < 2; i++) await settleRuns([run], true);
  expect(await balance(student)).toBe(10 * MICROS - 12_000);
  expect(await balance(owner)).toBe(-120_000);

  expect(await holdCredit(admin, adminsRun)).toBe(true);
  await holdCredit(student, inAdmins);
  await useSandbox(adminsRun, admin, `ws-${admin}`, 1);
  await useSandbox(inAdmins, null, `ws-${admin}`, 1);
  await settleRuns([adminsRun, inAdmins], true);
  expect(await balance(admin)).toBe(0);
});

// @lat: [[tests#Tests#Credit#Paid once]]
it("adds a top-up only when Stripe says it is paid, and once", async () => {
  const [user, other] = [await newUser("student"), await newUser("student")];
  const url = await startTopUp({ id: user, email: "ann@example.com", roles: ["student"] }, 25, "http://localhost:3000");
  const sessionId = url.split("/").pop()!;
  expect(await finishTopUp(sessionId, user)).toBe("open");
  expect(await balance(user)).toBe(0);
  const back = await fetch(url, { method: "POST", redirect: "manual" });
  expect(back.headers.get("location")).toBe(`http://localhost:3000/credit?session=${sessionId}`);

  expect(await finishTopUp(sessionId, other)).toBeNull();
  const body = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", livemode: false, data: { object: { id: sessionId } } });
  const sign = (secret: string) => Stripe.webhooks.generateTestHeaderString({ payload: body, secret });
  await expect(handleStripeEvent(body, sign("whsec_other"))).rejects.toThrow("signature");
  await expect(handleStripeEvent(body.replace("completed", "expired"), sign("whsec_local"))).rejects.toThrow("signature");
  expect(await balance(user)).toBe(0);
  await Promise.all([handleStripeEvent(body, sign("whsec_local")), handleStripeEvent(body, sign("whsec_local")), finishTopUp(sessionId, user)]);
  expect(await balance(user)).toBe(25 * MICROS);
  expect(await balance(other)).toBe(0);
});

// @lat: [[tests#Tests#Credit#Money that goes back]]
it("takes refunds and disputes off, whatever order they arrive in", async () => {
  const user = await newUser("student");
  const payment = `pi_${await pay(user, 10)}`;
  await correctTopUp(payment, "refund", 400);
  await correctTopUp(payment, "refund", 100); // Older news.
  expect(await balance(user)).toBe(6 * MICROS);
  await correctTopUp(payment, "refund", 1000);
  expect(await balance(user)).toBe(0);
  for (const kind of ["dispute", "dispute_won", "dispute"] as const) await correctTopUp(payment, kind, 1000);
  expect(await balance(user)).toBe(0);
  await correctTopUp("pi_unknown", "refund", 1000); // Not one of ours.

  // Refunded before the app heard that it was paid.
  const [late] = await (await useDb()).insert(payments).values({ userId: user, cents: 1000, isLive: false }).returning();
  await addTopUp(late!.id, "pi_late", 1000);
  expect(await balance(user)).toBe(0);
});

// @lat: [[tests#Tests#Credit#Test money stays test money]]
it("keeps the credit of test payments apart from real ones", async () => {
  const user = await newUser("student");
  await pay(user, 50);
  process.env.STRIPE_SECRET_KEY = "sk_live_x";
  expect(creditSettings()!.isLive).toBe(true);
  expect(await holdCredit(user, crypto.randomUUID())).toBe(false);
  await pay(user, 10, true);
  expect(await balance(user, true)).toBe(10 * MICROS);
  expect(await balance(user)).toBe(50 * MICROS);
});

// @lat: [[tests#Tests#Credit#Nobody gives themselves credit]]
it("lets users see only their own credit, and change none", async () => {
  const [ann, bob] = [await newUser("student"), await newUser("student")];
  await pay(ann, 10);
  await pay(bob, 10);
  expect((await as(ann, (db) => db.select().from(creditEntries))).map((row) => row.userId)).toEqual([ann]);
  expect((await as(ann, (db) => db.select().from(payments))).map((row) => row.userId)).toEqual([ann]);
  for (const work of [
    (db: Db) => db.insert(creditEntries).values({ userId: ann, kind: "top_up", micros: 1, isLive: false }),
    (db: Db) => db.update(creditEntries).set({ micros: 1 }),
    (db: Db) => db.delete(creditEntries),
    (db: Db) => db.update(payments).set({ status: "paid" }),
  ]) expect(await refusal(as(ann, async (db) => { await work(db); }))).toMatch(/permission denied/);
});
