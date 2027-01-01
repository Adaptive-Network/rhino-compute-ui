import { eq } from "drizzle-orm";

/** Renames a chapter, lesson or step. */
export default defineEventHandler(async (event) => {
  const courseId = uuidParam(event);
  await taughtCourse(event, courseId);
  const { item: { id, kind } } = await taughtItem(event, courseId, toUuid(getRouterParam(event, "itemId"), "The item"));
  const title = toName((await readObject(event)).title);
  const table = { chapter: tables.chapters, lesson: tables.lessons, step: tables.steps }[kind];
  await asUser(event, (db) => db.update(table).set({ title }).where(eq(table.id, id)));
  return { id };
});
