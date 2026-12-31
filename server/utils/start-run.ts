import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { missingSettings } from "../compute/target";
import type { runs } from "../db/schema";
import { buildWorkspace, solveDefinition } from "../workflows/run";

/** Saves a run and starts its workflow. */
export async function startRun(values: Omit<typeof runs.$inferInsert, "id">) {
  const missing = missingSettings();
  if (missing.length) throw createError({ statusCode: 503, statusMessage: `Runs aren't set up yet. Missing: ${missing.join(", ")}` });

  const db = await useDb();
  const [run] = await db.insert(tables.runs).values(values).returning({ id: tables.runs.id });
  try {
    const { runId } = await start(values.kind === "solve" ? solveDefinition : buildWorkspace, [run!.id]);
    await db.update(tables.runs).set({ workflowRunId: runId }).where(eq(tables.runs.id, run!.id));
  } catch (error) {
    await db.update(tables.runs).set({ status: "failed", error: (error as Error).message, finishedAt: new Date() }).where(eq(tables.runs.id, run!.id));
    throw error;
  }
  return run!;
}
