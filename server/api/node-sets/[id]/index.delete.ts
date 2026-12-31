import { and, count, eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const db = await useDb();
  const [used] = await db.select({ count: count() }).from(tables.definitions).where(eq(tables.definitions.nodeSetId, id));
  if (used?.count) throw createError({ statusCode: 409, statusMessage: `${used.count} definition${used.count === 1 ? " uses" : "s use"} this node set` });
  await db.delete(tables.nodeSets).where(and(eq(tables.nodeSets.id, id), eq(tables.nodeSets.isBuiltIn, false)));
  return { deleted: true };
});
