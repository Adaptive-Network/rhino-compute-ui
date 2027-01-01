import { and, eq, inArray } from "drizzle-orm";
import { pluginPath, removeFiles } from "../../../compute/files";

export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const [plugin] = await asUser(event, (db) => db.delete(tables.plugins).where(and(eq(tables.plugins.id, id), inArray(tables.plugins.workspaceId, ownedBy(db, requireUser(event))))).returning({ workspaceId: tables.plugins.workspaceId }));
  if (plugin) await removeFiles([pluginPath(plugin.workspaceId, id)]);
  return { deleted: true };
});
