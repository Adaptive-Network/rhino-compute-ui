import { and, eq } from "drizzle-orm";
import { templatesOf } from "../../../compute/store";

/** The components that the editor shows. */
export default defineEventHandler(async (event) => {
  const [workspace] = await asUser(event, (db) => db.select().from(tables.workspaces).where(and(eq(tables.workspaces.id, getRouterParam(event, "id")!), eq(tables.workspaces.ownerId, requireUser(event).id))));
  if (!workspace) throw notFound("Workspace");
  return sendJson(event, templatesOf(workspace));
});
