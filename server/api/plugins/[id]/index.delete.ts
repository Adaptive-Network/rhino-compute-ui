import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  await (await useDb()).delete(tables.plugins).where(eq(tables.plugins.id, uuidParam(event)));
  return { deleted: true };
});
