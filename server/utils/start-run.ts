import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { start } from "workflow/api";
import { missingSettings } from "../compute/target";
import type { Db } from "../db/index";
import type { runs } from "../db/schema";
import { buildWorkspace, solveDefinition } from "../workflows/run";

/** Saves a run of the user, who pays for it, and starts its workflow. `check` can refuse it, in the same transaction. */
export async function startRun(event: H3Event, values: Omit<typeof runs.$inferInsert, "id" | "userId">, check?: (db: Db) => Promise<void>) {
  const missing = missingSettings();
  if (missing.length) throw createError({ statusCode: 503, statusMessage: `Runs aren't set up yet. Missing: ${missing.join(", ")}` });

  const [run] = await asUser(event, async (db) => {
    await check?.(db);
    return db.insert(tables.runs).values({ ...values, userId: requireUser(event).id }).returning({ id: tables.runs.id });
  });
  const update = (set: Partial<typeof runs.$inferInsert>) => asUser(event, (db) => db.update(tables.runs).set(set).where(eq(tables.runs.id, run!.id)));
  try {
    const { runId } = await start(values.kind === "solve" ? solveDefinition : buildWorkspace, [run!.id]);
    await update({ workflowRunId: runId });
  } catch (error) {
    await update({ status: "failed", error: (error as Error).message, finishedAt: new Date() });
    throw error;
  }
  return run!;
}
