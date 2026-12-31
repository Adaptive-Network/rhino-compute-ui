import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const theme = toTheme((await readObject(event)).theme);
  await asUser(event, (db) => db.update(tables.users).set({ theme }).where(eq(tables.users.id, requireUser(event).id)));
  return { theme };
});
