import { and, eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const [row] = await asUser(event, (db) => db.select({ definition: tables.definitions, learner: tables.users.email }).from(tables.definitions)
    .leftJoin(tables.users, eq(tables.users.id, tables.definitions.learnerId)).where(and(eq(tables.definitions.id, uuidParam(event)), visibleTo(db, user))));
  if (!row) throw notFound("Definition");
  const { learnerId } = row.definition;
  // An instructor can look at a student's work, but not change it.
  return { ...row.definition, learner: row.learner, isEditable: !learnerId || learnerId === user.id, components: row.definition.stepId ? await componentsToGo(row.definition.stepId, row.definition.document) : null };
});
