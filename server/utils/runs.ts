import { eq, getTableColumns, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/index";
import { definitions, workspaces, runs } from "../db/schema";

const { document: _, output: __, ghx: ___, ...columns } = getTableColumns(runs);

/** Runs without their large columns, and with the names that go with their ids. */
export const selectRuns = (db: Db) => db
  .select({ ...columns, definition: definitions.name, workspace: workspaces.name, hasOutput: sql<boolean>`${isNotNull(runs.output)}`, hasGhx: sql<boolean>`${isNotNull(runs.ghx)}` })
  .from(runs)
  .leftJoin(definitions, eq(definitions.id, runs.definitionId))
  .innerJoin(workspaces, eq(workspaces.id, runs.workspaceId))
  .$dynamic();
