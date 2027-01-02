import { eq } from "drizzle-orm";
import { tryCleanUp } from "../../../../compute/cleanup";

/** Deletes a lesson or step with the work of students on it, or takes a chapter away and leaves its lessons in its place. */
export default defineEventHandler(async (event) => {
  const courseId = uuidParam(event);
  await taughtCourse(event, courseId);
  const { item, tree } = await taughtItem(event, courseId, toUuid(getRouterParam(event, "itemId"), "The item"));
  const { chapters, lessons, steps } = tables;
  if (item.kind === "chapter") {
    await asUser(event, async (db) => {
      await db.delete(chapters).where(eq(chapters.id, item.id));
      await saveOrder(db, courseId, tree.flatMap((other) => (other.id === item.id ? item.items : [other])));
    });
    return { deleted: true };
  }
  const table = item.kind === "step" ? steps : lessons;
  await asUser(event, (db) => db.delete(table).where(eq(table.id, item.id)));
  await tryCleanUp();
  return { deleted: true };
});
