import { and, eq, inArray, sql } from "drizzle-orm";

/** Saves what is in the body. `revision` is the one the page last saw: if it is old, another tab saved first. */
// @lat: [[storage#Storage#Saving]]
export default defineEventHandler(async (event) => {
  const id = uuidParam(event);
  const body = await readObject(event);
  if (!Number.isInteger(body.revision)) throw invalid("The body needs the revision it is based on");
  if (body.workspaceId !== undefined) await ownWorkspace(event, String(body.workspaceId));
  return asUser(event, async (db) => {
    const own = ownedBy(db, requireUser(event));
    const [saved] = await db.update(tables.definitions).set({
      ...(body.document !== undefined && { document: toDocument(body.document) }),
      ...(body.name !== undefined && { name: toName(body.name) }),
      ...(body.editorVersion !== undefined && { editorVersion: toEditorVersion(body.editorVersion) }),
      ...(body.workspaceId !== undefined && { workspaceId: String(body.workspaceId) }),
      revision: sql`${tables.definitions.revision} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(tables.definitions.id, id), inArray(tables.definitions.workspaceId, own), eq(tables.definitions.revision, body.revision as number)))
      .returning({ revision: tables.definitions.revision, updatedAt: tables.definitions.updatedAt });
    if (saved) return saved;
    const [exists] = await db.select({ id: tables.definitions.id }).from(tables.definitions).where(and(eq(tables.definitions.id, id), inArray(tables.definitions.workspaceId, own)));
    throw exists ? createError({ statusCode: 409, statusMessage: "This definition was changed somewhere else" }) : notFound("Definition");
  });
});
