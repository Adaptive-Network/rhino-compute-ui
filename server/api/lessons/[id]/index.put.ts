import { and, eq, isNull } from "drizzle-orm";

/** Changes only what is in the body. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const lesson = await taughtLesson(event, uuidParam(event));
  const body = await readObject(event);
  const { lessons, definitions } = tables;
  const definitionId = body.definitionId === undefined ? lesson.definitionId : body.definitionId === null ? null : toUuid(body.definitionId, "The starting definition");
  const isMoved = definitionId !== lesson.definitionId;
  // Students would work in this person's workspace, and on their bill.
  if (isMoved && lesson.instructorId !== user.id) throw forbidden("Only the instructor of this course can choose its definitions");
  await asUser(event, async (db) => {
    const [start] = isMoved && definitionId ? await db.select({ workspaceId: definitions.workspaceId }).from(definitions).where(and(eq(definitions.id, definitionId), editableBy(db, user), isNull(definitions.learnerId))) : [];
    if (isMoved && definitionId && !start) throw notFound("Definition");
    await db.update(lessons).set({
      ...(body.title !== undefined && { title: toName(body.title) }),
      ...(body.content !== undefined && { content: toText(body.content, 100_000) }),
      ...(body.components !== undefined && { components: toComponents(body.components) }),
      ...(body.theme !== undefined && { theme: toWorkspaceTheme(body.theme) }),
      // Without an editor there is nothing to run.
      needsRun: !!definitionId && (body.needsRun === undefined ? lesson.needsRun : toBoolean(body.needsRun)),
      definitionId,
      updatedAt: new Date(),
    }).where(eq(lessons.id, lesson.id));
    if (start) await moveWork(db, eq(lessons.id, lesson.id), start.workspaceId);
  });
  return { id: lesson.id };
});
