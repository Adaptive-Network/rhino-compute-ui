import { and, eq, inArray, isNull } from "drizzle-orm";
import { MAX_PLUGIN } from "../../../../compute/plugin";
import { PART_SIZE } from "#shared/upload";

export default defineEventHandler(async (event) => {
  const pluginId = uuidParam(event);
  requireUser(event);
  const managed = (await accessOf(event)).workspaces_manage;
  const index = Number(getRouterParam(event, "index"));
  if (!Number.isInteger(index) || index < 0 || index >= Math.ceil(MAX_PLUGIN / PART_SIZE)) throw invalid("Bad part number");
  const content = await readRawBody(event, false);
  if (!content?.length || content.length > PART_SIZE) throw invalid("Bad part size");
  await asUser(event, async (db) => {
    const [plugin] = await db.select({ id: tables.plugins.id }).from(tables.plugins).where(and(eq(tables.plugins.id, pluginId), inArray(tables.plugins.workspaceId, managed), isNull(tables.plugins.sha256)));
    if (!plugin) throw notFound("Upload");
    // A part that is sent again replaces itself.
    await db.insert(tables.pluginParts).values({ pluginId, index, content })
      .onConflictDoUpdate({ target: [tables.pluginParts.pluginId, tables.pluginParts.index], set: { content } });
  });
  return { index };
});
