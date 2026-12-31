// Turns what Compute returned into what a NodePen editor shows on its ports.
import type { Solution } from "./editor-protocol";
import type { ComputeItem, SolveOutput } from "./runs";

type Value = { type: string; description: string; order: number; value: string };

const NAMES: Record<string, string> = {
  "System.Double": "number",
  "System.Int32": "integer",
  "System.Boolean": "boolean",
  "System.String": "string",
  "Rhino.Geometry.Point3d": "point",
  "Rhino.Geometry.Vector3d": "vector",
  "Rhino.Geometry.Plane": "plane",
  "Rhino.Geometry.Line": "line",
  "Rhino.Geometry.Circle": "circle",
  "Rhino.Geometry.Rectangle3d": "rectangle",
  "Rhino.Geometry.Box": "box",
  "Rhino.Geometry.Brep": "brep",
  "Rhino.Geometry.Extrusion": "extrusion",
  "Rhino.Geometry.SubD": "subd",
  "Rhino.Geometry.Mesh": "mesh",
  "Rhino.Geometry.Interval": "domain",
};
/** NodePen's name for a .NET type, or `data`. */
export const typeOf = (type: string) => NAMES[type] ?? (/Curve$|Arc$|Polyline$/.test(type) ? "curve" : "data");

/** Compute sends every value as JSON in a string, except some texts, which it sends as they are. */
export const parseData = (data: string): unknown => {
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
};

const round = (value: unknown) => String(Number(Number(value).toFixed(4)));

export function describe({ type, data }: ComputeItem): string {
  const value = parseData(data) as any;
  const name = typeOf(type);
  if (name === "number") return round(value);
  if (name === "point" || name === "vector") return `{${[value.X, value.Y, value.Z].map(round).join(", ")}}`;
  if (name === "line") return `Line (L:${round(Math.hypot(value.To.X - value.From.X, value.To.Y - value.From.Y, value.To.Z - value.From.Z))})`;
  if (name === "circle") return `Circle (R:${round(value.Radius)})`;
  if (name === "domain") return `${round(value.T0)} To ${round(value.T1)}`;
  // Anything else that is an object is geometry, and its JSON says nothing to a person.
  if (value !== null && typeof value === "object") return type.split(".").at(-1)!;
  return String(value);
}

const statsOf = (branches: { values: Value[] }[]) => {
  const counts = branches.map((branch) => branch.values.length);
  const valueCount = counts.reduce((sum, count) => sum + count, 0);
  return {
    branchCount: branches.length,
    branchValueCountDomain: counts.length ? [Math.min(...counts), Math.max(...counts)] : [0, 0],
    treeStructure: valueCount === 0 ? "empty" : branches.length > 1 ? "tree" : valueCount > 1 ? "list" : "single",
    valueCount,
    valueTypes: [...new Set(branches.flatMap((branch) => branch.values.map((value) => value.type)))],
  };
};

/** `modelUrl` is a file that shared/display.ts made from the same output. */
// @lat: [[runs#Runs#Results#Canvas values]]
export function toSolution(id: string, output: SolveOutput, modelUrl: string | null): Solution {
  const nodeSolutionData: Record<string, any> = {};
  const values = new Map(output.values?.map((value) => [value.ParamName, value.InnerTree]));

  for (const { name, nodeInstanceId, portInstanceId } of output.outputs ?? []) {
    const tree = values.get(name);
    if (!tree) continue;
    const branches = Object.entries(tree).map(([path, items], order) => ({
      order,
      path,
      values: items.map((item, order): Value => {
        const text = describe(item);
        return { type: typeOf(item.type), description: text, order, value: text };
      }),
    }));
    const node = (nodeSolutionData[nodeInstanceId] ??= {
      nodeInstanceId,
      nodeRuntimeData: { durationMs: 0, messages: [] },
      nodeDynamicData: { ports: { input: { canAdd: [], canRemove: [] }, output: { canAdd: [], canRemove: [] } } },
      portSolutionData: {},
    });
    node.portSolutionData[portInstanceId] = { portInstanceId, dataTree: { branches, stats: statsOf(branches) } };
  }

  return {
    solutionId: id,
    solutionModelUrl: modelUrl,
    // NodePen treats any message here as a failed run, so Compute's own errors, which can be about a single
    // component, are shown beside the editor instead.
    documentRuntimeData: { durationMs: output.solveMs ?? 0, exceptionMessages: output.error ? [output.error] : [] },
    nodeSolutionData,
  };
}
