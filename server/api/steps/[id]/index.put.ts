import { and, eq, inArray, isNull } from "drizzle-orm";

/** Changes only what is in the body. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const step = await taughtStep(event, uuidParam(event));
  const body = await readObject(event);
  const { steps, definitions, workspaces } = tables;
  const pick = (value: unknown, current: string | null, what: string) => (value === undefined ? current : value === null ? null : toUuid(value, what));
  const definitionId = pick(body.definitionId, step.definitionId, "The starting definition");
  // Without an editor there is nothing to finish.
  const solutionId = definitionId && pick(body.solutionId, step.solutionId, "The finished version");
  const isMoved = definitionId !== step.definitionId;
  const isChanged = isMoved || solutionId !== step.solutionId;
  // Students would work in this person's workspace, with its plugins.
  if (isChanged && step.instructorId !== user.id) throw forbidden("Only the instructor of this course can choose its definitions");
  if (solutionId && solutionId === definitionId) throw invalid("The finished version can't be the starting definition, because students get a copy of that");
  await asUser(event, async (db) => {
    const ids = [definitionId, solutionId].filter((id) => id !== null);
    const found = isChanged && ids.length ? await db.select({ id: definitions.id, workspaceId: definitions.workspaceId, organisationId: workspaces.organisationId }).from(definitions)
      .innerJoin(workspaces, eq(workspaces.id, definitions.workspaceId)).where(and(inArray(definitions.id, ids), editableBy(db, user), isNull(definitions.learnerId))) : [];
    if (isChanged && found.length !== ids.length) throw notFound("Definition");
    if (found.some((item) => item.organisationId !== step.organisationId)) throw invalid(step.organisationId ? "The definitions of this course must be in a workspace of its organisation" : "The definitions of this course must be in a workspace of your own");
    if (new Set(found.map((item) => item.workspaceId)).size > 1) throw invalid("The finished version must be in the same workspace as the starting definition");
    await db.update(steps).set({
      ...(body.title !== undefined && { title: toName(body.title) }),
      ...(body.content !== undefined && { content: toText(body.content, 100_000) }),
      ...(body.instructions !== undefined && { instructions: toInstructions(body.instructions) }),
      // Without an editor there is nothing to run.
      needsRun: !!definitionId && (body.needsRun === undefined ? step.needsRun : toBoolean(body.needsRun)),
      definitionId,
      solutionId,
      updatedAt: new Date(),
    }).where(eq(steps.id, step.id));
    if (isMoved && found[0]) await moveWork(db, eq(steps.id, step.id), found[0].workspaceId);
  });
  return { id: step.id };
});
