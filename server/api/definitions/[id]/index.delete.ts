import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  await (await useDb()).delete(tables.definitions).where(eq(tables.definitions.id, uuidParam(event)));
  return { deleted: true };
});
