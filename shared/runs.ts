// What a run reports, shared by the workflow, the API and the pages.

export type RunKind = "solve" | "build";
export type RunStatus = "running" | "succeeded" | "failed" | "cancelled";
/** A package from Yak, Rhino's package manager. */
export type Package = { name: string; version: string };
/** Which plugin components the editor shows: all of them, or those with the keyword "NodePen". */
export type ComponentFilter = "all" | "marked";

/** Written to the workflow's stream, and sent to the browser as server-sent events. Timestamps are epoch ms. */
export type RunEvent = { timestamp: number } & (
  | { type: "StageStarted"; stage: string }
  | { type: "StageFinished"; stage: string; durationMs: number }
  | { type: "SandboxReady"; sandbox: string }
  | { type: "RhinoStarting" }
  | { type: "RhinoReady"; startupMs: number }
  | { type: "SolveStarted" }
  | { type: "SolveFinished"; durationMs: number }
  | { type: "LibraryStarted" }
  | { type: "LibraryFinished"; components: number; fromPlugins: number; marked: number }
  | { type: "Log"; source: "install" | "yak" | "compute" | "solve"; line: string }
  | { type: "Failed"; error: string }
);

export type RunTimings = {
  /** Until the solve sandbox was ready. Includes building a missing snapshot. */
  sandboxMs?: number;
  rhinoMs?: number;
  solveMs?: number;
  totalMs?: number;
};

export type ComputeItem = { type: string; data: string };
export type ComputeValue = { ParamName: string; InnerTree: Record<string, ComputeItem[]> };

/** out.json, as vm/nodepen-solve writes it. */
export type SolveOutput = {
  error?: string;
  /** What the converter left out. */
  warnings?: string[];
  outputs?: { name: string; nodeInstanceId: string; portInstanceId: string }[];
  values?: ComputeValue[];
  computeErrors?: string[];
  computeWarnings?: string[];
  meshes?: { param: string; path: string; index: number; meshes: unknown[] }[];
  solveMs?: number;
  meshMs?: number;
};

/** Estimates in US dollars, from measured use and list prices. See shared/prices.ts. */
export type Spend = {
  /** Sandboxes, and the storage of their snapshots. */
  vercelUsd: number;
  rhinoUsd: number;
};

export type WorkspaceUsage = {
  /** `local`: runs on a Compute of your own, so the counts are the app's and not Vercel's. */
  source: "vercel" | "local";
  /** False when Vercel didn't answer. The sandbox numbers are then from the last time it did. */
  isCurrent: boolean;
  sandboxRuns: number;
  averageMs: number | null;
  definitions: number;
  storageBytes: number;
  spend: Spend;
};
