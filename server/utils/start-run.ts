import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { getRun, start } from "workflow/api";
import { holdCredit, settleRuns } from "../compute/credit";
import { missingSettings } from "../compute/target";
import type { Db } from "../db/index";
import type { runs } from "../db/schema";
import { buildWorkspace, solveDefinition } from "../workflows/run";

/** Saves a run of the user and starts its workflow. `check` can refuse it, or say who else pays for it, in the same transaction. */
export async function startRun(event: H3Event, values: Omit<typeof runs.$inferInsert, "id" | "userId" | "payerId">, check?: (db: Db) => Promise<string | null>) {
  const missing = missingSettings();
  if (missing.length) throw createError({ statusCode: 503, statusMessage: `Runs aren't set up yet. Missing: ${missing.join(", ")}` });

  const [run] = await asUser(event, async (db) => {
    const payerId = (await check?.(db)) ?? null;
    return db.insert(tables.runs).values({ ...values, userId: requireUser(event).id, payerId }).returning({ id: tables.runs.id, payerId: tables.runs.payerId });
  });
  // Not in that transaction, because users can't write to credit. Nothing has started yet, so a refused run can go again.
  const isHeld = await holdCredit(run!.payerId ?? requireUser(event).id, run!.id).catch((error) => void console.error(error));
  if (!isHeld) {
    await (await useDb()).delete(tables.runs).where(eq(tables.runs.id, run!.id));
    if (isHeld === undefined) throw createError({ statusCode: 503, statusMessage: "Couldn't check the credit for this run. Try again in a moment" });
    throw createError({ statusCode: 402, statusMessage: run!.payerId ? "This run comes with the course, but its instructor is out of credit. Let them know" : "You don't have enough credit for a run. Top up under Credit" });
  }
  // As the server itself: the run is there now, and has to stay known also when the user loses access at this moment.
  const update = async (set: Partial<typeof runs.$inferInsert>) => (await useDb()).update(tables.runs).set(set).where(eq(tables.runs.id, run!.id));
  let workflowRunId: string | undefined;
  try {
    // The workflow notes its own id too, so a server that stops right after this leaves a run that can be cancelled.
    ({ runId: workflowRunId } = await start(values.kind === "solve" ? solveDefinition : buildWorkspace, [run!.id]));
    await update({ workflowRunId });
  } catch (error) {
    if (workflowRunId) await getRun(workflowRunId).cancel().catch((other) => void console.error(other));
    await update({ status: "failed", error: (error as Error).message, finishedAt: new Date() });
    await settleRuns([run!.id], true);
    throw error;
  }
  return { id: run!.id };
}
