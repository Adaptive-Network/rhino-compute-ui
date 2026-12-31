// The node sets that come with the app. The component lists are from nodepen-nodes and node-pen-converter.
import gh1 from "../seed/gh1-templates.json" with { type: "json" };
import gh2 from "../seed/gh2-templates.json" with { type: "json" };
import type { NodeTemplate } from "../../shared/editor-protocol.ts";
import type { Db } from "./index.ts";
import { nodeSets } from "./schema.ts";

const builtIn = (id: string, name: string, description: string, language: "gh" | "ghz", templates: NodeTemplate[]) =>
  ({ id, name, description, language, templates, templateCount: templates.length, isBuiltIn: true });

const parameters = (gh1 as NodeTemplate[]).filter((template) => template.category === "Params");

export const builtInSets = [
  builtIn("gh1-starter", "Grasshopper 1 starter", "Parameters, inputs, simple maths, and C# and Python scripts", "gh", gh1 as NodeTemplate[]),
  builtIn("gh1-parameters", "Grasshopper 1 parameters", "Only parameters and inputs, to try an editor with a small library", "gh", parameters),
  builtIn("gh2-starter", "Grasshopper 2 starter", "For trying the editor. Grasshopper 2 definitions can't be run yet", "ghz", gh2 as NodeTemplate[]),
];

export const seed = async (db: Db) => {
  await db.insert(nodeSets).values(builtInSets).onConflictDoNothing();
};
