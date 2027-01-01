import { count, eq } from "drizzle-orm";
import { removeFolder, workspaceFolder } from "../../../compute/files";
import { removeOldImages } from "../../../compute/store";
import { computeTarget } from "../../../compute/target";

export default defineEventHandler(async (event) => {
  const { id, ownerId } = await managedWorkspace(event, getRouterParam(event, "id")!);
  await asUser(event, async (db) => {
    const [used] = await db.select({ count: count(), work: count(tables.definitions.learnerId) }).from(tables.definitions).where(eq(tables.definitions.workspaceId, id));
    if (used?.count) throw createError({ statusCode: 409, statusMessage: `${used.count} definition${used.count === 1 ? " is" : "s are"} in this workspace${used.work ? `, of which ${used.work} by students on lessons` : ""}` });
    await db.insert(tables.formerWorkspaces).values({ id, ownerId: ownerId! });
    await db.delete(tables.workspaces).where(eq(tables.workspaces.id, id));
  });
  await removeFolder(workspaceFolder(id));
  if (computeTarget() === "vercel") await removeOldImages(id);
  return { deleted: true };
});
