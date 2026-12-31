import { eq, getTableColumns, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/index";
import { definitions, nodeSets, runs } from "../db/schema";

const { document: _, output: __, ghx: ___, ...columns } = getTableColumns(runs);

/** Runs without their large columns, and with the names that go with their ids. */
export const selectRuns = (db: Db) => db
  .select({ ...columns, definition: definitions.name, nodeSet: nodeSets.name, hasOutput: sql<boolean>`${isNotNull(runs.output)}`, hasGhx: sql<boolean>`${isNotNull(runs.ghx)}` })
  .from(runs)
  .leftJoin(definitions, eq(definitions.id, runs.definitionId))
  .innerJoin(nodeSets, eq(nodeSets.id, runs.nodeSetId))
  .$dynamic();
