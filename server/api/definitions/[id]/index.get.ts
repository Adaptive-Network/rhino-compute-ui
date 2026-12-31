import { and, eq, inArray } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const db = await useDb();
  const [definition] = await db.select().from(tables.definitions).where(and(eq(tables.definitions.id, uuidParam(event)), inArray(tables.definitions.workspaceId, ownedBy(db, requireUser(event)))));
  if (!definition) throw notFound("Definition");
  return definition;
});
