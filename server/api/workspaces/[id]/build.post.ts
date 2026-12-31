import { eq } from "drizzle-orm";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const [workspace] = await (await useDb()).select({ language: tables.workspaces.language }).from(tables.workspaces).where(eq(tables.workspaces.id, id));
  if (!workspace) throw notFound("Workspace");
  if (workspace.language === "ghz") throw invalid("Grasshopper 2 workspaces can't be built yet");
  return startRun({ kind: "build", workspaceId: id });
});
