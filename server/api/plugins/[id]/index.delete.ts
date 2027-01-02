import { and, eq, inArray } from "drizzle-orm";
import { tryCleanUp } from "../../../compute/cleanup";

export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  requireUser(event);
  const managed = (await accessOf(event)).workspaces_manage;
  await asUser(event, (db) => db.delete(tables.plugins).where(and(eq(tables.plugins.id, id), inArray(tables.plugins.workspaceId, managed))));
  await tryCleanUp();
  return { deleted: true };
});
