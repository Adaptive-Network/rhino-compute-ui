import { eq } from "drizzle-orm";
import { templatesOf } from "../../../compute/store";

/** The components that the editor shows. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const [workspace] = await asUser(event, (db) => db.select().from(tables.workspaces).where(eq(tables.workspaces.id, getRouterParam(event, "id")!)));
  if (!workspace) throw notFound("Workspace");
  return sendJson(event, templatesOf(workspace));
});
