// What the app needs to know of NodePen's own types. Loose on purpose: the app stores documents and passes them along.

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
