import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const db = await useDb();
  const [set] = await db.select().from(tables.nodeSets).where(eq(tables.nodeSets.id, getRouterParam(event, "id")!));
  if (!set) throw notFound("Node set");
  return set;
});
