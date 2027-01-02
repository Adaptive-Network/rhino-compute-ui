import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { PluginError, toYak } from "../../../compute/plugin";
import { pluginPath, putFile, removeFiles } from "../../../compute/files";
import { joinParts } from "../../../compute/store";

/** Checks the file. One that can't be used is deleted right away. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  requireUser(event);
  const managed = (await accessOf(event)).workspaces_manage;
  const [plugin] = await asUser(event, (db) => db.select().from(tables.plugins).where(and(eq(tables.plugins.id, id), inArray(tables.plugins.workspaceId, managed))));
  if (!plugin) throw notFound("Upload");
  const content = await joinParts(id);
  try {
    if (content.length !== plugin.size) throw new PluginError("The upload isn't complete. Try again");
    toYak(plugin.fileName, content, id);
  } catch (error) {
    await asUser(event, (db) => db.delete(tables.plugins).where(eq(tables.plugins.id, id)));
    throw error instanceof PluginError ? invalid(error.message) : error;
  }
  await putFile(pluginPath(plugin.workspaceId, id), content);
  const isFinished = await asUser(event, async (db) => {
    const [finished] = await db.update(tables.plugins).set({ sha256: createHash("sha256").update(content).digest("hex") }).where(eq(tables.plugins.id, id)).returning({ id: tables.plugins.id });
    if (!finished) return false;
    await db.delete(tables.pluginParts).where(eq(tables.pluginParts.pluginId, id));
    return true;
  });
  if (!isFinished) {
    // Deleted meanwhile, maybe before its file was there.
    await removeFiles([pluginPath(plugin.workspaceId, id)]);
    throw notFound("Upload");
  }
  return { id };
});
