import { desc, eq, sql } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const { definitions, workspaces, runs } = tables;
  const db = await useDb();
  return db.select({
    id: definitions.id,
    name: definitions.name,
    editorVersion: definitions.editorVersion,
    workspaceId: definitions.workspaceId,
    workspace: workspaces.name,
    revision: definitions.revision,
    updatedAt: definitions.updatedAt,
    nodeCount: sql<number>`(select count(*) from jsonb_object_keys(${definitions.document} -> 'nodes'))`.mapWith(Number),
    lastRun: sql<string | null>`(select status from ${runs} where ${runs.definitionId} = ${definitions.id} order by ${runs.createdAt} desc limit 1)`,
  }).from(definitions).innerJoin(workspaces, eq(workspaces.id, definitions.workspaceId)).where(eq(workspaces.ownerId, requireUser(event).id)).orderBy(desc(definitions.updatedAt));
});
