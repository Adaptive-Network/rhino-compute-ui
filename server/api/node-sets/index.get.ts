import { asc, desc, getTableColumns } from "drizzle-orm";
import { baseName, imageName } from "../../compute/policy";
import { vmVersion } from "../../compute/vm-assets.gen";

export default defineEventHandler(async () => {
  const db = await useDb();
  const { templates: _, ...columns } = getTableColumns(tables.nodeSets);
  const [sets, images] = await Promise.all([
    db.select(columns).from(tables.nodeSets).orderBy(desc(tables.nodeSets.isBuiltIn), asc(tables.nodeSets.createdAt), asc(tables.nodeSets.name)),
    db.select().from(tables.images),
  ]);
  const ready = new Set(images.filter((image) => image.readyAt).map((image) => image.name));
  // As far as this database knows: a run still checks that the snapshot is there.
  return sets.map((set) => ({ ...set, isImageReady: ready.has(baseName(vmVersion)) && ready.has(imageName(vmVersion, set.packages)) }));
});
