import { and, eq } from "drizzle-orm";
import { removeFiles } from "../../../compute/files";

/** Its lessons go with it, and so does the work of students on them. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  const files = await workFiles((await asUser(event, (db) => lessonsOf(db, id))).map((lesson) => lesson.id));
  await asUser(event, (db) => db.delete(tables.courses).where(and(eq(tables.courses.id, id), taughtBy(requireUser(event)))));
  await removeFiles(files);
  return { deleted: true };
});
