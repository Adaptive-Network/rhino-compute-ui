import { count, eq } from "drizzle-orm";
import { removeFolder, workspaceFolder } from "../../../compute/files";
import { removeOldImages } from "../../../compute/store";
import { computeTarget } from "../../../compute/target";

export default defineEventHandler(async (event) => {
  const { id } = await ownWorkspace(event, getRouterParam(event, "id")!);
  const db = await useDb();
  const [used] = await db.select({ count: count() }).from(tables.definitions).where(eq(tables.definitions.workspaceId, id));
  if (used?.count) throw createError({ statusCode: 409, statusMessage: `${used.count} definition${used.count === 1 ? " is" : "s are"} in this workspace` });
  await db.transaction(async (tx) => {
    await tx.insert(tables.formerWorkspaces).values({ id, ownerId: requireUser(event).id });
    await tx.delete(tables.workspaces).where(eq(tables.workspaces.id, id));
  });
  await removeFolder(workspaceFolder(id));
  if (computeTarget() === "vercel") await removeOldImages(id);
  return { deleted: true };
});
