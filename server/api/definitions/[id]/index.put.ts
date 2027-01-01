import { and, eq, isNull, sql } from "drizzle-orm";

/** Saves what is in the body. `revision` is the one the page last saw: if it is old, another tab saved first. */
// @lat: [[storage#Storage#Saving]]
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const body = await readObject(event);
  if (!Number.isInteger(body.revision)) throw invalid("The body needs the revision it is based on");
  if (body.workspaceId !== undefined) await ownWorkspace(event, String(body.workspaceId));
  return asUser(event, async (db) => {
    const own = editableBy(db, requireUser(event));
    const [saved] = await db.update(tables.definitions).set({
      ...(body.document !== undefined && { document: toDocument(body.document) }),
      ...(body.name !== undefined && { name: toName(body.name) }),
      ...(body.workspaceId !== undefined && { workspaceId: String(body.workspaceId) }),
      revision: sql`${tables.definitions.revision} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(tables.definitions.id, id), own, eq(tables.definitions.revision, body.revision as number),
      // Work on a lesson stays in the workspace of the lesson.
      body.workspaceId !== undefined ? isNull(tables.definitions.learnerId) : undefined))
      .returning({ revision: tables.definitions.revision, updatedAt: tables.definitions.updatedAt });
    if (saved && body.workspaceId !== undefined) await moveWork(db, eq(tables.lessons.definitionId, id), String(body.workspaceId));
    if (saved) return saved;
    const [exists] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), own));
    throw exists ? createError({ statusCode: 409, statusMessage: "This definition was changed somewhere else" }) : notFound("Definition");
  });
});
