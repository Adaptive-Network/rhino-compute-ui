import { eq } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { SHARED } from "../compute/sandbox";
import { spendByWorkspace, spendElsewhere } from "../compute/usage";
import { computeTarget } from "../compute/target";

/**
 * The estimated spend of the user: in their workspaces, deleted ones included, and with their runs on lessons. That of
 * the base snapshot, which everyone shares, is apart.
 */
export default defineEventHandler(async (event) => {
  const { formerWorkspaces } = tables;
  const user = requireUser(event);
  const { spend: { [SHARED]: shared = { vercelUsd: 0, rhinoUsd: 0 }, ...spend }, lessons } = await asUser(event, async (db) => {
    const own = await union(usableWorkspaces(db), db.select({ id: formerWorkspaces.id }).from(formerWorkspaces).where(eq(formerWorkspaces.ownerId, user.id)));
    const ids = [SHARED, ...own.map((workspace) => workspace.id)];
    return { spend: await spendByWorkspace(ids, user.id, db), lessons: await spendElsewhere(user.id, ids, db) };
  });
  const all = [...Object.values(spend), lessons];
  const total = { vercelUsd: all.reduce((sum, item) => sum + item.vercelUsd, 0), rhinoUsd: all.reduce((sum, item) => sum + item.rhinoUsd, 0) };
  return { source: computeTarget(), total, lessons, shared, workspaces: spend };
});
