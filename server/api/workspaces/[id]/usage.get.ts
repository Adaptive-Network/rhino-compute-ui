import { eq } from "drizzle-orm";
import { usageOf } from "../../../compute/usage";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const [workspace] = await (await useDb()).select({ id: tables.workspaces.id }).from(tables.workspaces).where(eq(tables.workspaces.id, id));
  if (!workspace) throw notFound("Workspace");
  return usageOf(id);
});
