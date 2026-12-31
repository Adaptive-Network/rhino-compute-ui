// What a run reports, shared by the workflow, the API and the pages.

export type RunKind = "solve" | "image";
export type RunStatus = "running" | "succeeded" | "failed" | "cancelled";
export type Package = { name: string; version: string };

/** Written to the workflow's stream, and sent to the browser as server-sent events. Timestamps are epoch ms. */
export type RunEvent = { timestamp: number } & (
  | { type: "StageStarted"; stage: string }
  | { type: "StageFinished"; stage: string; durationMs: number }
  | { type: "SandboxReady"; sandbox: string }
  | { type: "RhinoStarting" }
  | { type: "RhinoReady"; startupMs: number }
  | { type: "SolveStarted" }
  | { type: "SolveFinished"; durationMs: number }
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
