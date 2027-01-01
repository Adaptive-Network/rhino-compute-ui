import { MAX_COMMENT_NODES } from "#shared/live";

/** Says that the user is here and what they point at, and answers with what is new. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const { revision, comments, nodeIds, cursor } = await readObject(event);
  return meet(event, uuidParam(event), {
    revision: typeof revision === "number" ? revision : null, comments: String(comments ?? ""), cursor: toPoint(cursor),
    // Selecting everything in a large script is fine: the others see the first ones.
    nodeIds: toNodeIds(Array.isArray(nodeIds) ? nodeIds.slice(0, MAX_COMMENT_NODES) : []),
  });
});
