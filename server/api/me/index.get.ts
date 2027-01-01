import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const { id, email, roles } = requireUser(event);
  const [user] = await asUser(event, (db) => db.select({ theme: tables.users.theme }).from(tables.users).where(eq(tables.users.id, id)));
  return { email, roles, theme: user!.theme };
});
