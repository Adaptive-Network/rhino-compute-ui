export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const templates = toTemplates(body.templates);
  const db = await useDb();
  const [set] = await db.insert(tables.nodeSets).values({
    id: crypto.randomUUID(),
    name: toName(body.name),
    description: String(body.description ?? "").slice(0, 1000),
    language: body.language === "ghz" ? "ghz" : "gh",
    templates,
    templateCount: templates.length,
    packages: toPackages(body.packages ?? []),
  }).returning({ id: tables.nodeSets.id });
  return set;
});
