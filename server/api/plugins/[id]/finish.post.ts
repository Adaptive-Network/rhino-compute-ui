import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { PluginError, toYak } from "../../../compute/plugin";
import { readPlugin } from "../../../compute/store";

/** Checks the file. One that can't be used is deleted right away. */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const db = await useDb();
  const [plugin] = await db.select().from(tables.plugins).where(eq(tables.plugins.id, id));
  if (!plugin) throw notFound("Upload");
  const content = await readPlugin(id);
  try {
    if (content.length !== plugin.size) throw new PluginError("The upload isn't complete. Try again");
    toYak(plugin.fileName, content, id);
  } catch (error) {
    await db.delete(tables.plugins).where(eq(tables.plugins.id, id));
    throw error instanceof PluginError ? invalid(error.message) : error;
  }
  await db.update(tables.plugins).set({ sha256: createHash("sha256").update(content).digest("hex") }).where(eq(tables.plugins.id, id));
  return { id };
});
