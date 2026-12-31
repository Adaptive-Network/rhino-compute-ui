import { eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/index";
import { definitions, workspaces, runs } from "../db/schema";

const { document: _, ...columns } = getTableColumns(runs);

/** Runs without their large columns, and with the names that go with their ids. */
export const selectRuns = (db: Db) => db
  .select({ ...columns, definition: definitions.name, workspace: workspaces.name })
  .from(runs)
  .leftJoin(definitions, eq(definitions.id, runs.definitionId))
  .innerJoin(workspaces, eq(workspaces.id, runs.workspaceId))
  .$dynamic();
