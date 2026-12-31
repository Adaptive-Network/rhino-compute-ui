// The workspaces that come with the app. The component lists are from nodepen-nodes and node-pen-converter.
import gh1 from "../seed/gh1-templates.json" with { type: "json" };
import gh2 from "../seed/gh2-templates.json" with { type: "json" };
import type { NodeTemplate } from "../../shared/editor-protocol.ts";
import type { Db } from "./index.ts";
import { workspaces } from "./schema.ts";

/** What a workspace starts with. A build adds the rest of Grasshopper's components. */
export const defaultTemplates = { gh: gh1 as NodeTemplate[], ghz: gh2 as NodeTemplate[] };

const parameters = defaultTemplates.gh.filter((template) => template.category === "Params");
const builtIn = { isBuiltIn: true };

export const builtInWorkspaces: (typeof workspaces.$inferInsert)[] = [
  { ...builtIn, id: "default", name: "Grasshopper", description: "Grasshopper as it comes, without plugins", templateCount: defaultTemplates.gh.length },
  { ...builtIn, id: "parameters", name: "Parameters only", description: "Only parameters and inputs, to try an editor with a small library", ownTemplates: parameters, templateCount: parameters.length },
  { ...builtIn, id: "grasshopper-2", name: "Grasshopper 2", description: "For trying the editor. Grasshopper 2 definitions can't be run yet", language: "ghz", templateCount: defaultTemplates.ghz.length },
];

/** Examples of themes. Unlike the ones above they are ordinary workspaces, so they are only added to an empty store. */
const examples: (typeof workspaces.$inferInsert)[] = [
  { id: "indigo", name: "Indigo", theme: "indigo", description: "Yellow nodes and pink wires on indigo" },
  { id: "clay", name: "Clay", theme: "clay", description: "Warm colours and round corners" },
  { id: "monotone", name: "Monotone", theme: "monotone", description: "Quiet greys and sharp corners" },
].map((workspace) => ({ ...workspace, templateCount: defaultTemplates.gh.length }) as typeof workspaces.$inferInsert);

export const seed = async (db: Db) => {
  const [existing] = await db.select({ id: workspaces.id }).from(workspaces).limit(1);
  if (!existing) await db.insert(workspaces).values(examples).onConflictDoNothing();
  await db.insert(workspaces).values(builtInWorkspaces).onConflictDoNothing();
};
