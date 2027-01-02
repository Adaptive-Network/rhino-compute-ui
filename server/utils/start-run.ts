import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { start } from "workflow/api";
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
    return db.insert(tables.runs).values({ ...values, userId: requireUser(event).id, payerId }).returning({ id: tables.runs.id });
  });
  // As the server itself: the run is there now, and has to stay known also when the user loses access at this moment.
  const update = async (set: Partial<typeof runs.$inferInsert>) => (await useDb()).update(tables.runs).set(set).where(eq(tables.runs.id, run!.id));
  try {
    const { runId } = await start(values.kind === "solve" ? solveDefinition : buildWorkspace, [run!.id]);
    await update({ workflowRunId: runId });
  } catch (error) {
    await update({ status: "failed", error: (error as Error).message, finishedAt: new Date() });
    throw error;
  }
  return run!;
}
