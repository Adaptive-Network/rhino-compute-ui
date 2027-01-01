import { and, eq, isNull, sql } from "drizzle-orm";
import type { H3Event } from "h3";

/** Students follow a step to its workspace, so that has to stay with who the course is of. */
async function checkMove(event: H3Event, id: string, to: { organisationId: string | null }) {
  const [from] = await asUser(event, (db) => db.select({ organisationId: tables.workspaces.organisationId }).from(tables.definitions)
    .innerJoin(tables.workspaces, eq(tables.workspaces.id, tables.definitions.workspaceId)).where(and(eq(tables.definitions.id, id), editableBy(db, requireUser(event)))));
  if (from && (await usesOf(event, id)).length && from.organisationId !== to.organisationId) throw createError({ statusCode: 409, statusMessage: "A course uses this definition, so it has to stay in a workspace of the same organisation" });
}

/** Saves what is in the body. `revision` is the one the page last saw: if it is old, another tab saved first. */
// @lat: [[storage#Storage#Saving]]
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const body = await readObject(event);
  if (!Number.isInteger(body.revision)) throw invalid("The body needs the revision it is based on");
  if (body.workspaceId !== undefined) await checkMove(event, id, await ownWorkspace(event, String(body.workspaceId)));
  const saved = await asUser(event, async (db) => {
    const own = editableBy(db, requireUser(event));
    const [saved] = await db.update(tables.definitions).set({
      ...(body.document !== undefined && { document: toDocument(body.document) }),
      ...(body.name !== undefined && { name: toName(body.name) }),
      ...(body.workspaceId !== undefined && { workspaceId: String(body.workspaceId) }),
      revision: sql`${tables.definitions.revision} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(tables.definitions.id, id), own, eq(tables.definitions.revision, body.revision as number),
      // Work on a step stays in the workspace of the step.
      body.workspaceId !== undefined ? isNull(tables.definitions.learnerId) : undefined))
      .returning({ revision: tables.definitions.revision, updatedAt: tables.definitions.updatedAt, stepId: tables.definitions.stepId });
    if (saved && body.workspaceId !== undefined) await moveWork(db, eq(tables.steps.definitionId, id), String(body.workspaceId));
    if (saved) return saved;
    const [exists] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), own));
    throw exists ? createError({ statusCode: 409, statusMessage: "This definition was changed somewhere else" }) : notFound("Definition");
  });
  // The page shows how many are left, which only the server can count.
  return { ...saved, components: saved.stepId && body.document !== undefined ? await componentsToGo(saved.stepId, toDocument(body.document)) : undefined };
});
