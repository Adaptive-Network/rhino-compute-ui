import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { NodePenDocument, NodeTemplate } from "../../shared/editor-protocol.ts";
import type { Package, RunKind, RunStatus, RunTimings, SolveOutput } from "../../shared/runs.ts";

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp({ withTimezone: true }).notNull().defaultNow();

/** The components an editor offers, and the Yak packages a sandbox needs to run them. */
export const nodeSets = pgTable("node_sets", {
  id: text().primaryKey(),
  name: text().notNull(),
  description: text().notNull().default(""),
  /** `gh` is Grasshopper 1. Grasshopper 2 (`ghz`) definitions can be edited, but the converter can't run them. */
  language: text().$type<"gh" | "ghz">().notNull().default("gh"),
  templates: jsonb().$type<NodeTemplate[]>().notNull(),
  templateCount: integer().notNull(),
  packages: jsonb().$type<Package[]>().notNull().default([]),
  /** Seeded by the app: can't be changed or deleted, only used. */
  isBuiltIn: boolean().notNull().default(false),
  createdAt,
  updatedAt,
});

export const definitions = pgTable("definitions", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  document: jsonb().$type<NodePenDocument>().notNull(),
  nodeSetId: text().notNull().references(() => nodeSets.id),
  /** An id from editors/versions.json. */
  editorVersion: text().notNull(),
  /** Goes up with every save, so that a second tab can't silently overwrite the first. */
  revision: integer().notNull().default(1),
  createdAt,
  updatedAt,
});

export const runs = pgTable("runs", {
  id: uuid().primaryKey().defaultRandom(),
  kind: text().$type<RunKind>().notNull(),
  status: text().$type<RunStatus>().notNull().default("running"),
  /** The Vercel Workflow run, which has the live events. */
  workflowRunId: text(),
  definitionId: uuid().references(() => definitions.id, { onDelete: "cascade" }),
  nodeSetId: text().notNull().references(() => nodeSets.id, { onDelete: "cascade" }),
  /** What was run, because the definition may change meanwhile. */
  document: jsonb().$type<NodePenDocument>(),
  revision: integer(),
  output: jsonb().$type<SolveOutput>(),
  ghx: text(),
  timings: jsonb().$type<RunTimings>(),
  error: text(),
  createdAt,
  finishedAt: timestamp({ withTimezone: true }),
}, (table) => [index().on(table.definitionId, table.createdAt), index().on(table.createdAt)]);

/** Sandbox snapshots that runs boot from. A row without `readyAt` is a lock: that run is building it now. */
export const images = pgTable("images", {
  name: text().primaryKey(),
  runId: uuid().notNull(),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  readyAt: timestamp({ withTimezone: true }),
});
