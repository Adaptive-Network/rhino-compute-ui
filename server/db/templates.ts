// The component lists are from nodepen-nodes and node-pen-converter.
import gh1 from "../seed/gh1-templates.json" with { type: "json" };
import gh2 from "../seed/gh2-templates.json" with { type: "json" };
import type { NodeTemplate } from "../../shared/editor-protocol.ts";

/** What a workspace starts with. A build adds the rest of Grasshopper's components. */
export const defaultTemplates = { gh: gh1 as NodeTemplate[], ghz: gh2 as NodeTemplate[] };
