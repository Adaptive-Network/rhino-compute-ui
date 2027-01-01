import { and, eq, inArray, isNull } from "drizzle-orm";

/** Changes only what is in the body. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const lesson = await taughtLesson(event, uuidParam(event));
  const body = await readObject(event);
  const { lessons, definitions } = tables;
  const pick = (value: unknown, current: string | null, what: string) => (value === undefined ? current : value === null ? null : toUuid(value, what));
  const definitionId = pick(body.definitionId, lesson.definitionId, "The starting definition");
  // Without an editor there is nothing to finish.
  const solutionId = definitionId && pick(body.solutionId, lesson.solutionId, "The finished version");
  const isMoved = definitionId !== lesson.definitionId;
  const isChanged = isMoved || solutionId !== lesson.solutionId;
  // Students would work in this person's workspace, with its plugins.
  if (isChanged && lesson.instructorId !== user.id) throw forbidden("Only the instructor of this course can choose its definitions");
  if (solutionId && solutionId === definitionId) throw invalid("The finished version can't be the starting definition, because students get a copy of that");
  await asUser(event, async (db) => {
    const ids = [definitionId, solutionId].filter((id) => id !== null);
    const found = isChanged && ids.length ? await db.select({ id: definitions.id, workspaceId: definitions.workspaceId }).from(definitions).where(and(inArray(definitions.id, ids), editableBy(db, user), isNull(definitions.learnerId))) : [];
    if (isChanged && found.length !== ids.length) throw notFound("Definition");
    if (new Set(found.map((item) => item.workspaceId)).size > 1) throw invalid("The finished version must be in the same workspace as the starting definition");
    await db.update(lessons).set({
      ...(body.title !== undefined && { title: toName(body.title) }),
      ...(body.content !== undefined && { content: toText(body.content, 100_000) }),
      ...(body.theme !== undefined && { theme: toWorkspaceTheme(body.theme) }),
      // Without an editor there is nothing to run.
      needsRun: !!definitionId && (body.needsRun === undefined ? lesson.needsRun : toBoolean(body.needsRun)),
      definitionId,
      solutionId,
      updatedAt: new Date(),
    }).where(eq(lessons.id, lesson.id));
    if (isMoved && found[0]) await moveWork(db, eq(lessons.id, lesson.id), found[0].workspaceId);
  });
  return { id: lesson.id };
});
