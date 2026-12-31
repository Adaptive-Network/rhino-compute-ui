import { and, eq } from "drizzle-orm";
import { countTemplates } from "../../../compute/store";

/** Changes only what is in the body. `templates: null` goes back to the default components. */
export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const db = await useDb();
  const [workspace] = await db.update(tables.workspaces).set({
    ...(body.name !== undefined && { name: toName(body.name) }),
    ...(body.description !== undefined && { description: String(body.description).slice(0, 1000) }),
    ...(body.packages !== undefined && { packages: toPackages(body.packages) }),
    ...(body.componentFilter !== undefined && { componentFilter: toComponentFilter(body.componentFilter) }),
    ...(body.theme !== undefined && { theme: toWorkspaceTheme(body.theme) }),
    ...(body.templates !== undefined && { ownTemplates: body.templates === null ? null : toTemplates(body.templates) }),
    updatedAt: new Date(),
  }).where(and(eq(tables.workspaces.id, getRouterParam(event, "id")!), eq(tables.workspaces.ownerId, requireUser(event).id))).returning({ id: tables.workspaces.id });
  if (!workspace) throw notFound("Workspace");
  await countTemplates(workspace.id);
  return workspace;
});
