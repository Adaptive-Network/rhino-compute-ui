import { eq } from "drizzle-orm";
import { removeFiles } from "../../../compute/files";

/** The work of students on it goes with it. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtLesson(event, uuidParam(event));
  const files = await workFiles([id]);
  await asUser(event, (db) => db.delete(tables.lessons).where(eq(tables.lessons.id, id)));
  await removeFiles(files);
  return { deleted: true };
});
