// The messages between the app and an editor in its iframe. Every NodePen version is wrapped in a small host
// (editors/host-*) that speaks this, so the app never has to know which version it is talking to.
// Keep changes backwards compatible, or rebuild every version (`pnpm editors:build`).

/** Plain JSON on purpose: each version brings its own document types, and the app only passes documents along. */
export type NodePenDocument = {
  id: string;
  version: 1;
  meta: { name: string; description?: string; language?: "gh" | "ghz" } & Record<string, unknown>;
  nodes: Record<string, any>;
  groups: Record<string, any>;
  clusters: Record<string, any>;
  controls: { input: Record<string, any>; output: Record<string, any> };
  settings: { units: string } & Record<string, unknown>;
};
export type NodeTemplate = { guid: string; name: string; category: string; subcategory: string } & Record<string, any>;
/** A template that was read from a running Grasshopper (vm/nodepen-library). */
export type LibraryTemplate = NodeTemplate & { isPlugin: boolean; isMarked: boolean };
export type Solution = Record<string, any>;

export type EditorProps = {
  document: NodePenDocument;
  templates: NodeTemplate[];
  solution: Solution | null;
  dark: boolean;
  /** NodePen's CSS variables, such as `--np-ink`. Versions from before those keep their own look. */
  theme: Record<string, string>;
};

/** App → editor. `load` comes first and has everything; `update` has only what changed. */
export type ToEditor =
  | { channel: "nodepen"; type: "load"; props: EditorProps }
  | { channel: "nodepen"; type: "update"; props: Partial<EditorProps> };

/** Editor → app. */
export type FromEditor =
  | { channel: "nodepen"; type: "ready" }
  | { channel: "nodepen"; type: "change"; document: NodePenDocument }
  | { channel: "nodepen"; type: "undo" | "redo" | "run" }
  | { channel: "nodepen"; type: "edit-script"; script: unknown };
