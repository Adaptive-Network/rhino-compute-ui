import { desc, eq, isNull, sql } from "drizzle-orm";

/** The definitions in the user's workspaces, and in those that they share. Their work on lessons, and that of their students, is with the course. */
export default defineEventHandler(async (event) => {
  const { definitions, workspaces, runs } = tables;
  requireUser(event);
  return asUser(event, (db) => db.select({
    id: definitions.id,
    name: definitions.name,
    workspaceId: definitions.workspaceId,
    workspace: workspaces.name,
    organisationId: workspaces.organisationId,
    revision: definitions.revision,
    updatedAt: definitions.updatedAt,
    nodeCount: sql<number>`(select count(*) from jsonb_object_keys(${definitions.document} -> 'nodes'))`.mapWith(Number),
    lastRun: sql<string | null>`(select status from ${runs} where ${runs.definitionId} = ${definitions.id} order by ${runs.createdAt} desc limit 1)`,
  }).from(definitions).innerJoin(workspaces, eq(workspaces.id, definitions.workspaceId)).where(isNull(definitions.learnerId)).orderBy(desc(definitions.updatedAt)));
});
