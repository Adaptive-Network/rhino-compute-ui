import { eq } from "drizzle-orm";
import { pluginPath, removeFiles } from "../../../compute/files";

export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const [plugin] = await (await useDb()).delete(tables.plugins).where(eq(tables.plugins.id, id)).returning({ workspaceId: tables.plugins.workspaceId });
  if (plugin) await removeFiles([pluginPath(plugin.workspaceId, id)]);
  return { deleted: true };
});
