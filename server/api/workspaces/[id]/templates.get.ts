import { and, eq } from "drizzle-orm";
import { templatesOf } from "../../../compute/store";

/** The components that the editor shows. */
export default defineEventHandler(async (event) => {
  const [workspace] = await (await useDb()).select().from(tables.workspaces).where(and(eq(tables.workspaces.id, getRouterParam(event, "id")!), eq(tables.workspaces.ownerId, requireUser(event).id)));
  if (!workspace) throw notFound("Workspace");
  return sendJson(event, templatesOf(workspace));
});
