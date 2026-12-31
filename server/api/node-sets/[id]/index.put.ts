import { and, eq } from "drizzle-orm";

/** Changes only what is in the body, so the page can save packages without sending every template back. */
export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const templates = body.templates === undefined ? undefined : toTemplates(body.templates);
  const db = await useDb();
  const [set] = await db.update(tables.nodeSets).set({
    ...(body.name !== undefined && { name: toName(body.name) }),
    ...(body.description !== undefined && { description: String(body.description).slice(0, 1000) }),
    ...(body.packages !== undefined && { packages: toPackages(body.packages) }),
    ...(templates && { templates, templateCount: templates.length }),
    updatedAt: new Date(),
  }).where(and(eq(tables.nodeSets.id, getRouterParam(event, "id")!), eq(tables.nodeSets.isBuiltIn, false))).returning({ id: tables.nodeSets.id });
  if (!set) throw notFound("Your own node set");
  return set;
});
