import { bigint, boolean, customType, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { LibraryTemplate, NodePenDocument, NodeTemplate } from "../../shared/editor-protocol.ts";
import type { Theme, WorkspaceTheme } from "../../shared/themes.ts";
import type { ComponentFilter, Package, RunKind, RunStatus, RunTimings } from "../../shared/runs.ts";

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp({ withTimezone: true }).notNull().defaultNow();

/** Neon Auth has their name and address. This is what only the app knows. */
export const users = pgTable("users", {
  /** Of the user in Neon Auth, or `local`. */
  id: text().primaryKey(),
  theme: jsonb().$type<Theme>().notNull().default({ preset: "default" }),
  createdAt,
});

/** Grasshopper with a choice of plugins: what the editor offers, and what the sandbox of a run has installed. */
export const workspaces = pgTable("workspaces", {
  id: text().primaryKey(),
  /** Empty for what was made before there were accounts, until the admin signs in. */
  ownerId: text().references(() => users.id),
  name: text().notNull(),
  description: text().notNull().default(""),
  /** `gh` is Grasshopper 1. Grasshopper 2 (`ghz`) definitions can be edited, but the converter can't run them. */
  language: text().$type<"gh" | "ghz">().notNull().default("gh"),
  packages: jsonb().$type<Package[]>().notNull().default([]),
  componentFilter: text().$type<ComponentFilter>().notNull().default("all"),
  /** How the editor and the pages of this workspace look: a preset, or `user` for its owner's own theme. */
  theme: text().$type<WorkspaceTheme>().notNull().default("user"),
  /** A list to use instead of Grasshopper's default components. */
  ownTemplates: jsonb().$type<NodeTemplate[]>(),
  /** Every component that Grasshopper had loaded in the last build, before any filter. */
  library: jsonb().$type<LibraryTemplate[]>(),
  /** The snapshot that `library` was read from, so an old one can be told from a current one. */
  libraryImage: text(),
  /** How many components the editor shows. Kept here because the lists are large. */
  templateCount: integer().notNull().default(0),
  /** Not used any more. It is still here so that an older deployment on the same database keeps working. */
  isBuiltIn: boolean().notNull().default(false),
  createdAt,
  updatedAt,
}, (table) => [index().on(table.ownerId)]);

/** Whose a deleted workspace was, because what it cost still counts. */
export const formerWorkspaces = pgTable("former_workspaces", {
  id: text().primaryKey(),
  ownerId: text().notNull().references(() => users.id),
});

const bytes = customType<{ data: Buffer; driverData: Uint8Array }>({ dataType: () => "bytea", fromDriver: (value) => Buffer.from(value) });

/** An uploaded plugin, for packages that Yak doesn't have. */
export const plugins = pgTable("plugins", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: text().notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  fileName: text().notNull(),
  size: integer().notNull(),
  /** Set once every part has arrived and the file was checked. */
  sha256: text(),
  createdAt,
});

/** An upload that is still arriving: in parts, because Vercel takes at most 4.5 MB in one request. */
export const pluginParts = pgTable("plugin_parts", {
  pluginId: uuid().notNull().references(() => plugins.id, { onDelete: "cascade" }),
  index: integer().notNull(),
  content: bytes().notNull(),
}, (table) => [primaryKey({ columns: [table.pluginId, table.index] })]);

export const definitions = pgTable("definitions", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  document: jsonb().$type<NodePenDocument>().notNull(),
  workspaceId: text().notNull().references(() => workspaces.id),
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
  workspaceId: text().notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  /** What was run, because the definition may change meanwhile. */
  document: jsonb().$type<NodePenDocument>(),
  revision: integer(),
  /** Whether there is an output.json and a definition.ghx for this run. See server/compute/files.ts. */
  hasOutput: boolean().notNull().default(false),
  hasGhx: boolean().notNull().default(false),
  timings: jsonb().$type<RunTimings>(),
  error: text(),
  createdAt,
  finishedAt: timestamp({ withTimezone: true }),
}, (table) => [index().on(table.definitionId, table.createdAt), index().on(table.createdAt)]);

/** Sandbox snapshots that runs boot from. A row without `readyAt` is a lock: that run is building it now. */
export const images = pgTable("images", {
  name: text().primaryKey(),
  runId: uuid().notNull(),
  /** Whose snapshot it is. The base belongs to none. */
  workspaceId: text(),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  readyAt: timestamp({ withTimezone: true }),
});

/** Stands in for a blob store while there is none. */
export const files = pgTable("files", {
  path: text().primaryKey(),
  content: bytes().notNull(),
  size: integer().notNull(),
  createdAt,
});

/**
 * A copy of what Vercel reports, which it only keeps for 14 days. A name is used again when a snapshot is rebuilt.
 * Has no foreign keys, so that spend stays when a workspace or run is deleted.
 */
export const sandboxes = pgTable("sandboxes", {
  name: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
  /** Or `SHARED`, for the base snapshot that every workspace uses. */
  workspaceId: text().notNull(),
  runId: uuid(),
  region: text().notNull(),
  vcpus: doublePrecision().notNull(),
  memoryMb: integer().notNull(),
  activeCpuMs: integer().notNull(),
  durationMs: integer(),
  /** What this cost at the prices of that time, so that a new price doesn't change old numbers. */
  vercelUsd: doublePrecision().notNull(),
  rhinoUsd: doublePrecision().notNull(),
  /** It has stopped, so its duration won't change any more. */
  isFinal: boolean().notNull().default(false),
}, (table) => [primaryKey({ columns: [table.name, table.createdAt] }), index().on(table.workspaceId, table.createdAt), index().on(table.runId)]);

/** When Rhino started in a sandbox. McNeel bills from then until the sandbox stops. */
export const rhinoStarts = pgTable("rhino_starts", {
  sandbox: text().primaryKey(),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Every snapshot there ever was, because Vercel bills for its storage until it is deleted. */
export const snapshots = pgTable("snapshots", {
  id: text().primaryKey(),
  /** The sandbox it was made from. */
  sandbox: text().notNull(),
  workspaceId: text().notNull(),
  sizeBytes: bigint({ mode: "number" }).notNull(),
  createdAt,
  removedAt: timestamp({ withTimezone: true }),
});
