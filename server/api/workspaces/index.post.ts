import { countTemplates } from "../../compute/store";

export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const db = await useDb();
  const [workspace] = await db.insert(tables.workspaces).values({
    id: crypto.randomUUID(),
    ownerId: requireUser(event).id,
    name: toName(body.name),
    description: String(body.description ?? "").slice(0, 1000),
    language: body.language === "ghz" ? "ghz" : "gh",
    packages: toPackages(body.packages ?? []),
    componentFilter: toComponentFilter(body.componentFilter ?? "all"),
    theme: toWorkspaceTheme(body.theme ?? "user"),
    ownTemplates: body.templates ? toTemplates(body.templates) : null,
  }).returning({ id: tables.workspaces.id });
  await countTemplates(workspace!.id);
  return workspace;
});
