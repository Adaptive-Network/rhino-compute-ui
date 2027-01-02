import { and, eq } from "drizzle-orm";
import { getRun } from "workflow/api";
import { settleRuns } from "../compute/credit";
import { runName } from "../compute/policy";
import { stopRun } from "../compute/sandbox";
import { releaseImages } from "../compute/store";
import { computeTarget } from "../compute/target";
import { syncSandboxes } from "../compute/usage";
import { useDb } from "../db/index";
import { runs } from "../db/schema";

export type ActiveRun = { id: string; workspaceId: string; workflowRunId: string | null };

/** Stops everything that a run has started. A cancelled workflow runs no more steps, not even its `finally`. */
async function stopWork({ id, workflowRunId }: ActiveRun) {
  const workflow = workflowRunId ? getRun(workflowRunId) : null;
  if (workflow && (await workflow.exists) && ["pending", "running"].includes(await workflow.status)) await workflow.cancel();
  if (computeTarget() !== "vercel") return;
  await stopRun(runName(id));
  await releaseImages(id);
}

/**
 * Ends a run from outside. It is only marked once everything has stopped, so when something fails it is still running
 * for everyone to see, and can be ended again. False if it ended by itself meanwhile.
 */
// @lat: [[runs#Runs#Starting and cancelling]]
export async function endRun(run: ActiveRun, values: { status: "cancelled" | "failed"; error?: string }, stop: (run: ActiveRun) => Promise<unknown> = stopWork) {
  await stop(run);
  const db = await useDb();
  const [ended] = await db.update(runs).set({ ...values, finishedAt: new Date() }).where(and(eq(runs.id, run.id), eq(runs.status, "running"))).returning({ workflowRunId: runs.workflowRunId });
  if (!ended) return false;
  // Its workflow began just now. One that begins after this sees that the run has ended, and stops by itself.
  if (ended.workflowRunId !== run.workflowRunId) await stop({ ...run, ...ended });
  if (computeTarget() === "vercel") await syncSandboxes(run.workspaceId).catch(() => {}); // Its cost counts too.
  await settleRuns([run.id], true);
  return true;
}
