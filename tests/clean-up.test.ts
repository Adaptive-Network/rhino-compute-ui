import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { cleanUp } from "../server/compute/cleanup";
import { putFile, readFile } from "../server/compute/files";
import { beginRun, claimImage, markReady, removeOldImages } from "../server/compute/store";
import { useDb } from "../server/db/index";
import { cleanups, creditEntries, definitions, files, images, pluginParts, plugins, runs, users, workspaces } from "../server/db/schema";
import { dailyCleanUp } from "../server/utils/daily-clean-up";
import { endRun } from "../server/utils/end-run";
import type { NodePenDocument } from "../shared/nodepen";

beforeAll(() => {
  process.env.PGLITE_DIR = "memory://";
  for (const name of ["DATABASE_URL", "BLOB_STORE_ID", "BLOB_READ_WRITE_TOKEN"]) delete process.env[name];
  process.env.LOCAL_COMPUTE_URL = "http://localhost:1"; // So that nothing here asks Vercel.
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const db = await useDb();
  for (const table of [runs, definitions, plugins, workspaces, images, files, creditEntries, cleanups]) await db.delete(table);
  await db.insert(workspaces).values({ id: "ws", name: "Test" });
});

const hours = (count: number) => new Date(Date.now() - count * 3_600_000);
const newDefinition = async () => (await (await useDb()).insert(definitions).values({ name: "a", document: {} as NodePenDocument, workspaceId: "ws" }).returning())[0]!.id;
const newRun = async (values: Partial<typeof runs.$inferInsert> = {}) => (await (await useDb()).insert(runs).values({ kind: "solve", workspaceId: "ws", ...values }).returning())[0]!;
const statusOf = async (id: string) => (await (await useDb()).select().from(runs).where(eq(runs.id, id)))[0]!.status;
const waiting = async () => (await (await useDb()).select().from(cleanups).orderBy(cleanups.id)).map((row) => row.target);

// @lat: [[tests#Tests#Cleaning up#Noted with the delete]]
it("notes the files of everything that a delete takes along, and nothing when it is rolled back", async () => {
  const db = await useDb();
  const definitionId = await newDefinition();
  const run = await newRun({ definitionId, status: "succeeded" });
  await putFile(`workspaces/ws/runs/${run.id}/output.json`, "{}");
  await db.transaction(async (tx) => {
    await tx.delete(definitions);
    throw new Error("no");
  }).catch(() => {});
  expect(await waiting()).toEqual([]);
  await db.delete(definitions).where(eq(definitions.id, definitionId));
  expect(await waiting()).toEqual([`workspaces/ws/runs/${run.id}/output.json`, `workspaces/ws/runs/${run.id}/definition.ghx`]);
  expect(await cleanUp()).toBe(0);
  expect(await readFile(`workspaces/ws/runs/${run.id}/output.json`)).toBeNull();
  expect(await waiting()).toEqual([]);

  const plugin = (await db.insert(plugins).values({ workspaceId: "ws", fileName: "a.gha", size: 1 }).returning())[0]!;
  await db.delete(workspaces);
  expect((await waiting()).sort()).toEqual([`workspaces/ws/plugins/${plugin.id}`, "ws"].sort());
});

// @lat: [[tests#Tests#Cleaning up#Tried again]]
it("keeps what failed for later, and does the rest", async () => {
  const db = await useDb();
  await db.insert(cleanups).values([{ kind: "workspace", target: "bad" }, { kind: "workspace", target: "good" }, { kind: "file", target: "workspaces/x/1" }]);
  const done: string[] = [];
  const removers = {
    files: async (paths: string[]) => void done.push(...paths),
    workspace: async (id: string) => { if (id === "bad" && !done.includes("fixed")) throw new Error("offline"); done.push(id); },
  };
  expect(await cleanUp(removers)).toBe(1);
  expect(done).toEqual(["workspaces/x/1", "good"]);
  expect(await db.select({ target: cleanups.target, error: cleanups.error }).from(cleanups)).toEqual([{ target: "bad", error: "offline" }]);
  // Hidden for an hour, so that two servers don't do the same.
  done.push("fixed");
  expect(await cleanUp(removers)).toBe(0);
  expect(await waiting()).toEqual(["bad"]);
  await db.update(cleanups).set({ dueAt: sql`now()` });
  expect(await cleanUp(removers)).toBe(0);
  expect(await waiting()).toEqual([]);
});

// @lat: [[tests#Tests#Cleaning up#A run that still writes]]
it("waits with the files of a run that is still going", async () => {
  const definitionId = await newDefinition();
  const run = await newRun({ definitionId });
  await (await useDb()).delete(definitions);
  await cleanUp();
  expect(await waiting()).toHaveLength(2);
  await putFile(`workspaces/ws/runs/${run.id}/output.json`, "late");
  await (await useDb()).update(cleanups).set({ dueAt: sql`now()` });
  await cleanUp();
  expect(await readFile(`workspaces/ws/runs/${run.id}/output.json`)).toBeNull();
});

// @lat: [[tests#Tests#Cleaning up#Snapshots of a deleted workspace]]
it("removes half-built snapshots only with their workspace", async () => {
  const run = crypto.randomUUID();
  const gone = async () => null;
  for (const name of ["old", "current"]) {
    await claimImage(name, run, "ws", gone);
    await markReady(name, run);
  }
  await claimImage("half", run, "ws", gone);
  const removed: string[] = [];
  const remove = async (name: string) => removed.push(name);
  await removeOldImages("ws", "current", remove);
  expect(removed).toEqual(["old"]);
  await removeOldImages("ws", undefined, remove);
  expect(removed.sort()).toEqual(["current", "half", "old"]);
});

// @lat: [[tests#Tests#Runs#Cancelling can be repeated]]
it("leaves a run running until it has really stopped", async () => {
  const run = await newRun({ workflowRunId: "w1" });
  await expect(endRun(run, { status: "cancelled" }, async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  expect(await statusOf(run.id)).toBe("running");
  expect(await endRun(run, { status: "cancelled" }, async () => {})).toBe(true);
  expect(await statusOf(run.id)).toBe("cancelled");
  expect(await endRun(run, { status: "cancelled" }, async () => {})).toBe(false);
});

// @lat: [[tests#Tests#Runs#Cancelled while starting]]
it("stops a workflow that begins before, during or after its run is cancelled", async () => {
  const after = await newRun();
  await endRun(after, { status: "cancelled" }, async () => {});
  expect(await beginRun(after.id, "w1")).toBe(false);

  const during = await newRun();
  const stopped: (string | null)[] = [];
  await endRun(during, { status: "cancelled" }, async ({ workflowRunId }) => {
    stopped.push(workflowRunId);
    if (!workflowRunId) expect(await beginRun(during.id, "w2")).toBe(true);
  });
  expect(stopped).toEqual([null, "w2"]);
});

// @lat: [[tests#Tests#Cleaning up#Every day]]
it("ends dead runs, releases their credit and deletes unfinished uploads, whatever else fails", async () => {
  const db = await useDb();
  await db.insert(users).values({ id: "u" }).onConflictDoNothing();
  const [dead, stuck, alive] = [await newRun({ createdAt: hours(7) }), await newRun({ createdAt: hours(8) }), await newRun({ createdAt: hours(1) })];
  const deleted = crypto.randomUUID();
  const ended = await newRun({ status: "failed" });
  await db.insert(creditEntries).values([dead.id, alive.id, deleted, ended.id].map((runId) => ({ userId: "u", kind: "run" as const, micros: -50_000, isLive: false, isSettled: false, runId })));
  const [old, fresh, finished] = await db.insert(plugins).values([{ createdAt: hours(25) }, { createdAt: hours(1) }, { createdAt: hours(25), sha256: "x" }].map((more) => ({ workspaceId: "ws", fileName: "a.gha", size: 1, ...more }))).returning();
  await db.insert(pluginParts).values({ pluginId: old!.id, index: 0, content: Buffer.from("x") });

  const result = await dailyCleanUp({
    end: (run) => endRun(run, { status: "failed", error: "stopped" }, async () => { if (run.id === stuck.id) throw new Error("offline"); }),
    record: async () => {},
    expire: async () => {},
    remove: () => cleanUp(),
  });
  expect(result).toEqual({ endedRuns: 1, settledRuns: 2, givenUpUploads: 1, failed: [`end run ${stuck.id}`] });
  expect([await statusOf(dead.id), await statusOf(stuck.id), await statusOf(alive.id)]).toEqual(["failed", "running", "running"]);
  const holds = await db.select({ runId: creditEntries.runId }).from(creditEntries).where(eq(creditEntries.isSettled, false));
  expect(holds).toEqual([{ runId: alive.id }]);
  expect((await db.select({ id: plugins.id }).from(plugins)).map((row) => row.id).sort()).toEqual([fresh!.id, finished!.id].sort());
  expect(await waiting()).toEqual([]);
});
