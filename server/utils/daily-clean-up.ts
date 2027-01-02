// Puts right what a server left half-done when it stopped at a bad moment. Everything here can be done twice.
import { and, eq, gt, isNull, lt, ne, notExists, or, sql } from "drizzle-orm";
import { cleanUp } from "../compute/cleanup";
import { settleRuns } from "../compute/credit";
import { runName } from "../compute/policy";
import { computeTarget } from "../compute/target";
import { recordExpired, recordSandbox } from "../compute/usage";
import { useDb } from "../db/index";
import { creditEntries, plugins, runs, sandboxes, snapshots } from "../db/schema";
import { type ActiveRun, endRun } from "./end-run";

/** More than a run can take, with its snapshots to build first. The trigger of `runs` counts on it too. */
const DEAD_AFTER = sql`now() - interval '6 hours'`;
/** Vercel forgets a stopped sandbox after this. */
const FORGOTTEN_AFTER = sql`now() - interval '14 days'`;
const UPLOAD_GIVEN_UP_AFTER = sql`now() - interval '1 day'`;
/** Each takes a few requests to Vercel, so the rest waits for the next day. In any order, so none waits forever. */
const MOST = 200;

type Work = { end: (run: ActiveRun) => Promise<unknown>; record: (sandbox: string) => Promise<unknown>; expire: (snapshot: string) => Promise<unknown>; remove: () => Promise<number> };
const work: Work = {
  end: (run) => endRun(run, { status: "failed", error: "This run stopped halfway. Start it again" }),
  record: (sandbox) => recordSandbox(sandbox),
  expire: (snapshot) => recordExpired(snapshot),
  remove: () => cleanUp(),
};

// @lat: [[storage#Storage#Cleaning up#Every day]]
export async function dailyCleanUp({ end, record, expire, remove }: Work = work) {
  const db = await useDb();
  const failed: string[] = [];
  const attempt = async (what: string, run: () => Promise<unknown>) => {
    try {
      await run();
      return 1;
    } catch (error) {
      console.error(`Couldn't ${what}`, error);
      failed.push(what);
      return 0;
    }
  };

  let endedRuns = 0;
  const dead = await db.select({ id: runs.id, workspaceId: runs.workspaceId, workflowRunId: runs.workflowRunId }).from(runs).where(and(eq(runs.status, "running"), lt(runs.createdAt, DEAD_AFTER))).limit(MOST);
  for (const run of dead) endedRuns += await attempt(`end run ${run.id}`, () => end(run));

  // Runs that are over, but whose cost isn't known: those that still hold credit, and those without a finished sandbox.
  const isRecorded = db.select({ name: sandboxes.name }).from(sandboxes).where(and(eq(sandboxes.name, sql`'np-run-' || ${runs.id}`), eq(sandboxes.isFinal, true)));
  const holding = await db.select({ id: creditEntries.runId }).from(creditEntries).leftJoin(runs, eq(runs.id, creditEntries.runId))
    .where(and(eq(creditEntries.kind, "run"), eq(creditEntries.isSettled, false), or(isNull(runs.id), ne(runs.status, "running")))).limit(MOST);
  const unknown = computeTarget() === "vercel"
    ? await db.select({ id: runs.id }).from(runs).where(and(ne(runs.status, "running"), gt(runs.createdAt, FORGOTTEN_AFTER), notExists(isRecorded))).orderBy(sql`random()`).limit(MOST)
    : [];
  let settledRuns = 0;
  for (const id of new Set([...holding, ...unknown].map((run) => run.id!))) {
    settledRuns += await attempt(`settle run ${id}`, async () => {
      if (computeTarget() === "vercel") await record(runName(id));
      await settleRuns([id], true);
    });
  }

  const stored = computeTarget() === "vercel"
    ? await db.select({ id: snapshots.id }).from(snapshots).where(isNull(snapshots.removedAt)).orderBy(sql`random()`).limit(MOST)
    : [];
  for (const { id } of stored) await attempt(`check snapshot ${id}`, () => expire(id));

  let givenUpUploads = 0;
  await attempt("delete unfinished uploads", async () => {
    givenUpUploads = (await db.delete(plugins).where(and(isNull(plugins.sha256), lt(plugins.createdAt, UPLOAD_GIVEN_UP_AFTER))).returning({ id: plugins.id })).length;
  });

  // Last, because those had files too.
  await attempt("remove files and snapshots", async () => {
    const left = await remove();
    if (left) throw new Error(`${left} are left`);
  });
  return { endedRuns, settledRuns, givenUpUploads, failed };
}
