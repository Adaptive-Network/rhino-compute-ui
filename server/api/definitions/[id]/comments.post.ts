export default defineEventHandler(async (event) => {
  requireUser(event);
  const { text, nodeIds, parentId } = await readObject(event);
  return addComment(event, uuidParam(event), { text: toComment(text), nodeIds: toNodeIds(nodeIds ?? []), parentId: parentId ? toUuid(parentId, "The comment") : null });
});
