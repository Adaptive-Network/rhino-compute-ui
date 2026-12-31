import { eq } from "drizzle-orm";
import { templatesOf } from "../../../compute/store";

/** The components that the editor shows. */
export default defineEventHandler(async (event) => {
  const [workspace] = await (await useDb()).select().from(tables.workspaces).where(eq(tables.workspaces.id, getRouterParam(event, "id")!));
  if (!workspace) throw notFound("Workspace");
  return sendJson(event, templatesOf(workspace));
});
