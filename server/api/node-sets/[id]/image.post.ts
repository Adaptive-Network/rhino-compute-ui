import { eq } from "drizzle-orm";
import { computeTarget } from "../../../compute/target";

export default defineEventHandler(async (event) => {
  if (computeTarget() === "local") throw invalid("A local Rhino.Compute has no snapshots");
  const id = getRouterParam(event, "id")!;
  const [set] = await (await useDb()).select({ id: tables.nodeSets.id }).from(tables.nodeSets).where(eq(tables.nodeSets.id, id));
  if (!set) throw notFound("Node set");
  return startRun({ kind: "image", nodeSetId: id });
});
