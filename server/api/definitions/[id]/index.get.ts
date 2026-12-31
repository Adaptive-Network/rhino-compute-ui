import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const [definition] = await (await useDb()).select().from(tables.definitions).where(eq(tables.definitions.id, uuidParam(event)));
  if (!definition) throw notFound("Definition");
  return definition;
});
