import type { LibraryTemplate, NodeTemplate } from "./editor-protocol.ts";
import type { ComponentFilter } from "./runs.ts";

/**
 * The components that a workspace's editor shows: the default ones or the workspace's own list, and what the last build
 * found. A list of its own is there to choose components, so then only plugins are added to it.
 */
// @lat: [[workspaces#Workspaces#Components]]
export function visibleTemplates(
  { base, hasOwnList, library, filter }: { base: NodeTemplate[]; hasOwnList: boolean; library: LibraryTemplate[]; filter: ComponentFilter },
): NodeTemplate[] {
  const known = new Set(base.map((template) => template.guid));
  const isShown = (template: LibraryTemplate) =>
    template.isPlugin ? filter === "all" || template.isMarked : !hasOwnList;
  // The base goes first: its templates also have the menu options that a running Grasshopper can't tell.
  return [...base, ...library.filter((template) => !known.has(template.guid) && isShown(template))];
}
