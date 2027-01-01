import { and, eq } from "drizzle-orm";
import { stepsIn } from "#shared/courses";
import { removeFiles } from "../../../compute/files";

/** What is in it goes with it, and so does the work of students on them. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  const files = await workFiles(stepsIn(await asUser(event, (db) => courseTree(db, id))).map((step) => step.id));
  await asUser(event, (db) => db.delete(tables.courses).where(and(eq(tables.courses.id, id), taughtBy(requireUser(event)))));
  await removeFiles(files);
  return { deleted: true };
});
