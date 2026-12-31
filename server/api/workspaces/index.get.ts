import { and, asc, eq, getTableColumns, inArray, isNotNull } from "drizzle-orm";
import { baseName, imageName } from "../../compute/policy";
import { computeTarget } from "../../compute/target";
import { vmVersion } from "../../compute/vm-assets.gen";

export default defineEventHandler(async (event) => {
  const db = await useDb();
  const user = requireUser(event);
  // Without the lists of components, which are megabytes.
  const { ownTemplates, library: _, ownerId, isBuiltIn: __, ...columns } = getTableColumns(tables.workspaces);
  const { id, workspaceId, fileName, size, sha256 } = getTableColumns(tables.plugins);
  const [workspaces, plugins, images] = await Promise.all([
    db.select({ ...columns, hasOwnTemplates: isNotNull(ownTemplates).mapWith(Boolean) }).from(tables.workspaces)
      .where(eq(ownerId, user.id)).orderBy(asc(tables.workspaces.createdAt), asc(tables.workspaces.name)),
    db.select({ id, workspaceId, fileName, size, sha256 }).from(tables.plugins).where(and(isNotNull(sha256), inArray(workspaceId, ownedBy(db, user)))).orderBy(asc(tables.plugins.createdAt)),
    db.select().from(tables.images),
  ]);
  const ready = new Set(images.filter((image) => image.readyAt).map((image) => image.name));
  const isLocal = computeTarget() === "local";

  return workspaces.map(({ libraryImage, ...workspace }) => {
    const own = plugins.filter((plugin) => plugin.workspaceId === workspace.id);
    const image = imageName(vmVersion, { ...workspace, plugins: own.map((plugin) => ({ sha256: plugin.sha256! })) });
    return {
      ...workspace,
      plugins: own.map(({ id, fileName, size }) => ({ id, fileName, size })),
      // As far as this database knows: a run still checks that the snapshot is there.
      isSnapshotReady: !isLocal && ready.has(baseName(vmVersion)) && ready.has(image),
      /** Whether the components are from the packages and plugins that it has now. */
      isLibraryCurrent: libraryImage === (isLocal ? "local" : image),
    };
  });
});
