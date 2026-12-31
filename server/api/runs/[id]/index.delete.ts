import { and, eq, inArray } from "drizzle-orm";
import { getRun } from "workflow/api";
import { runName } from "../../../compute/policy";
import { stopRun } from "../../../compute/sandbox";
import { releaseImages } from "../../../compute/store";
import { syncSandboxes } from "../../../compute/usage";
import { computeTarget } from "../../../compute/target";

/** Cancels a run. A cancelled workflow runs no more steps, not even its `finally`, so this stops the sandbox itself. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const db = await useDb();
  const [run] = await db.update(tables.runs).set({ status: "cancelled", finishedAt: new Date() })
    .where(and(eq(tables.runs.id, id), inArray(tables.runs.workspaceId, ownedBy(db, requireUser(event))), eq(tables.runs.status, "running"))).returning({ workflowRunId: tables.runs.workflowRunId, workspaceId: tables.runs.workspaceId });
  if (!run) throw createError({ statusCode: 409, statusMessage: "This run has already ended" });
  if (run.workflowRunId) await getRun(run.workflowRunId).cancel();
  if (computeTarget() === "vercel") {
    await stopRun(runName(id));
    await releaseImages(id);
    await syncSandboxes(run.workspaceId).catch(() => {}); // Its cost counts too.
  }
  return { cancelled: true };
});
