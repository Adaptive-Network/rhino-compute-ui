import { usageOf } from "../../../compute/usage";

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!;
  await ownWorkspace(event, id);
  return usageOf(id, requireUser(event).id);
});
