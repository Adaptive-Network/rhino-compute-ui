import { countTemplates } from "../../compute/store";

export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const organisationId = await toOrganisation(event, body.organisationId);
  const id = crypto.randomUUID();
  const [workspace] = await asUser(event, (db) => db.insert(tables.workspaces).values({
    id,
    organisationId,
    ownerId: requireUser(event).id,
    name: toName(body.name),
    description: String(body.description ?? "").slice(0, 1000),
    language: body.language === "ghz" ? "ghz" : "gh",
    packages: toPackages(body.packages ?? []),
    componentFilter: toComponentFilter(body.componentFilter ?? "all"),
    ownTemplates: body.templates ? toTemplates(body.templates) : null,
  }).returning({ id: tables.workspaces.id }), { workspaces_use: id, workspaces_manage: id });
  await countTemplates(workspace!.id);
  return workspace;
});
