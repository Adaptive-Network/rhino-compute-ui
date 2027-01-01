import { eq } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { SHARED } from "../compute/sandbox";
import { spendByWorkspace } from "../compute/usage";
import { computeTarget } from "../compute/target";

/** The estimated spend of the user's workspaces, deleted ones included, and that of the base snapshot everyone shares. */
export default defineEventHandler(async (event) => {
  const { formerWorkspaces } = tables;
  const user = requireUser(event);
  const { [SHARED]: shared = { vercelUsd: 0, rhinoUsd: 0 }, ...spend } = await asUser(event, async (db) => {
    const own = await union(ownedBy(db, user), db.select({ id: formerWorkspaces.id }).from(formerWorkspaces).where(eq(formerWorkspaces.ownerId, user.id)));
    return spendByWorkspace([SHARED, ...own.map((workspace) => workspace.id)], db);
  });
  const all = Object.values(spend);
  const total = { vercelUsd: all.reduce((sum, item) => sum + item.vercelUsd, 0), rhinoUsd: all.reduce((sum, item) => sum + item.rhinoUsd, 0) };
  return { source: computeTarget(), total, shared, workspaces: spend };
});
