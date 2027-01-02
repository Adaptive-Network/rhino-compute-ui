import { and, eq } from "drizzle-orm";
import { tryCleanUp } from "../../../compute/cleanup";

/** What is in it goes with it, and so does the work of students on them. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  await asUser(event, (db) => db.delete(tables.courses).where(and(eq(tables.courses.id, id), taughtBy(requireUser(event)))));
  await tryCleanUp();
  return { deleted: true };
});
