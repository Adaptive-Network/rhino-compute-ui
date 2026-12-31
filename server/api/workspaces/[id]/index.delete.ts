import { and, count, eq } from "drizzle-orm";
import { removeFolder, workspaceFolder } from "../../../compute/files";
import { removeOldImages } from "../../../compute/store";
import { computeTarget } from "../../../compute/target";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = await useDb();
  const [used] = await db.select({ count: count() }).from(tables.definitions).where(eq(tables.definitions.workspaceId, id));
  if (used?.count) throw createError({ statusCode: 409, statusMessage: `${used.count} definition${used.count === 1 ? " is" : "s are"} in this workspace` });
  const [deleted] = await db.delete(tables.workspaces).where(and(eq(tables.workspaces.id, id), eq(tables.workspaces.isBuiltIn, false))).returning({ id: tables.workspaces.id });
  if (!deleted) throw notFound("Your own workspace");
  await removeFolder(workspaceFolder(id));
  if (computeTarget() === "vercel") await removeOldImages(id);
  return { deleted: true };
});
