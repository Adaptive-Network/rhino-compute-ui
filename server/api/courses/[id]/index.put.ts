import { and, eq } from "drizzle-orm";

/** Changes only what is in the body. `order` is the new one of everything in it, see `saveOrder`. */
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  const body = await readObject(event);
  const { courses } = tables;
  const order = body.order === undefined ? null : toOrder(body.order);
  await asUser(event, async (db) => {
    await db.update(courses).set({
      ...(body.title !== undefined && { title: toName(body.title) }),
      ...(body.description !== undefined && { description: toText(body.description, 2000) }),
      ...(body.isPublished !== undefined && { isPublished: toBoolean(body.isPublished) }),
      ...(body.isOpen !== undefined && { isOpen: toBoolean(body.isOpen) }),
      ...(body.dailyRuns !== undefined && { dailyRuns: toDailyRuns(body.dailyRuns) }),
      ...(body.includedRuns !== undefined && { includedRuns: toIncludedRuns(body.includedRuns) }),
      updatedAt: new Date(),
    }).where(and(eq(courses.id, id), taughtBy(requireUser(event))));
    if (order) await saveOrder(db, id, order);
  });
  return { id };
});
