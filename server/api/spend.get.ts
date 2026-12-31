import { SHARED } from "../compute/sandbox";
import { spendByWorkspace } from "../compute/usage";
import { computeTarget } from "../compute/target";

/** The estimated spend of the whole app, and of each workspace. */
export default defineEventHandler(async () => {
  const { [SHARED]: shared = { vercelUsd: 0, rhinoUsd: 0 }, ...workspaces } = await spendByWorkspace();
  const all = [shared, ...Object.values(workspaces)];
  const total = { vercelUsd: all.reduce((sum, item) => sum + item.vercelUsd, 0), rhinoUsd: all.reduce((sum, item) => sum + item.rhinoUsd, 0) };
  return { source: computeTarget(), total, shared, workspaces };
});
