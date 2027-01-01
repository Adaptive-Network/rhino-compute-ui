export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  const workspace = await managedWorkspace(event, id);
  if (workspace.language === "ghz") throw invalid("Grasshopper 2 workspaces can't be built yet");
  return startRun(event, { kind: "build", workspaceId: id });
});
