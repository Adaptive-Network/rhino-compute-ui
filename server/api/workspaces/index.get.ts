import { asc, desc, getTableColumns, isNotNull } from "drizzle-orm";
import { baseName, imageName } from "../../compute/policy";
import { computeTarget } from "../../compute/target";
import { vmVersion } from "../../compute/vm-assets.gen";

export default defineEventHandler(async () => {
  const db = await useDb();
  // Without the lists of components, which are megabytes.
  const { ownTemplates, library: _, ...columns } = getTableColumns(tables.workspaces);
  const { id, workspaceId, fileName, size, sha256 } = getTableColumns(tables.plugins);
  const [workspaces, plugins, images] = await Promise.all([
    db.select({ ...columns, hasOwnTemplates: isNotNull(ownTemplates).mapWith(Boolean) }).from(tables.workspaces)
      .orderBy(desc(tables.workspaces.isBuiltIn), asc(tables.workspaces.createdAt), asc(tables.workspaces.name)),
    db.select({ id, workspaceId, fileName, size, sha256 }).from(tables.plugins).where(isNotNull(sha256)).orderBy(asc(tables.plugins.createdAt)),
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
