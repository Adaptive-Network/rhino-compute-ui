import { and, eq, inArray } from "drizzle-orm";
import { pluginPath, removeFiles } from "../../../compute/files";

export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  requireUser(event);
  const managed = (await accessOf(event)).workspaces_manage;
  const [plugin] = await asUser(event, (db) => db.delete(tables.plugins).where(and(eq(tables.plugins.id, id), inArray(tables.plugins.workspaceId, managed))).returning({ workspaceId: tables.plugins.workspaceId }));
  if (plugin) await removeFiles([pluginPath(plugin.workspaceId, id)]);
  return { deleted: true };
});
