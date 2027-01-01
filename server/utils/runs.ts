import { eq, getTableColumns, ne, sql } from "drizzle-orm";
import { SHARED } from "../compute/sandbox";
import type { Db } from "../db/index";
import { definitions, runs, sandboxes, users, workspaces } from "../db/schema";

const { document: _, ...columns } = getTableColumns(runs);

/** Runs without their large columns, with the names that go with their ids and what their sandboxes cost. */
export const selectRuns = (db: Db) => {
  // A run that happened to build the shared base doesn't pay for it.
  const cost = db.select({ runId: sandboxes.runId, vercelUsd: sql`sum(${sandboxes.vercelUsd})`.mapWith(Number).as("run_vercel_usd"), rhinoUsd: sql`sum(${sandboxes.rhinoUsd})`.mapWith(Number).as("run_rhino_usd") })
    .from(sandboxes).where(ne(sandboxes.workspaceId, SHARED)).groupBy(sandboxes.runId).as("cost");
  return db
    .select({ ...columns, definition: definitions.name, workspace: workspaces.name, startedBy: users.email, vercelUsd: cost.vercelUsd, rhinoUsd: cost.rhinoUsd })
    .from(runs)
    .leftJoin(definitions, eq(definitions.id, runs.definitionId))
    // A student may see the runs of their work, but not the workspace of their instructor.
    .leftJoin(workspaces, eq(workspaces.id, runs.workspaceId))
    .leftJoin(users, eq(users.id, runs.userId))
    .leftJoin(cost, eq(cost.runId, runs.id))
    .$dynamic();
};
