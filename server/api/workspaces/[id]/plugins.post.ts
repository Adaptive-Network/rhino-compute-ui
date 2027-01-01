import { and, eq } from "drizzle-orm";
import { MAX_PLUGIN } from "../../../compute/plugin";

/** Announces an upload. Its parts follow as PUT /api/plugins/:id/parts/:index, and then POST /api/plugins/:id/finish. */
export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const fileName = String(body.fileName ?? "").slice(0, 200);
  const size = Number(body.size);
  if (!/\.(gha|zip|yak)$/i.test(fileName)) throw invalid("Upload a .gha, .zip or .yak file");
  if (!Number.isInteger(size) || size < 1 || size > MAX_PLUGIN) throw invalid("A plugin can be at most 50 MB");
  const [workspace] = await asUser(event, (db) => db.select({ id: tables.workspaces.id }).from(tables.workspaces)
    .where(and(eq(tables.workspaces.id, getRouterParam(event, "id")!), eq(tables.workspaces.ownerId, requireUser(event).id), eq(tables.workspaces.language, "gh"))));
  if (!workspace) throw notFound("Grasshopper 1 workspace");
  const [plugin] = await asUser(event, (db) => db.insert(tables.plugins).values({ workspaceId: workspace.id, fileName, size }).returning({ id: tables.plugins.id }));
  return plugin;
});
