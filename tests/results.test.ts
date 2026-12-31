import { parseMeshBatchObject, parseDisplayItems } from "@selvajs/visualization/parse";
import rhino3dm, { type RhinoModule } from "rhino3dm";
import { beforeAll, describe, expect, it } from "vitest";
import { toDisplayBatch } from "../shared/display";
import type { ComputeItem, SolveOutput } from "../shared/runs";
import { toSolution } from "../shared/solution";

let rhino: RhinoModule;
beforeAll(async () => {
  rhino = await (rhino3dm as unknown as () => Promise<RhinoModule>)();
});

const output = (tree: Record<string, ComputeItem[]>, more: Partial<SolveOutput> = {}): SolveOutput => ({
  outputs: [{ name: "RH_OUT:A", nodeInstanceId: "node", portInstanceId: "port" }],
  values: [{ ParamName: "RH_OUT:A", InnerTree: tree }],
  ...more,
});
const item = (type: string, value: unknown): ComputeItem => ({ type, data: JSON.stringify(value) });

describe("canvas data", () => {
  // @lat: [[tests#Tests#Results#Values reach their port]]
  it("puts each value on the port that it came from", () => {
    const solution = toSolution("run", output({ "{0;0}": [item("System.Double", 1.23456)], "{0;1}": [item("System.Double", 2), item("System.Double", 3)] }), null);
    const { branches, stats } = solution.nodeSolutionData.node.portSolutionData.port.dataTree;
    expect(branches.map((b: any) => [b.path, b.values.map((v: any) => v.value)])).toEqual([["{0;0}", ["1.2346"]], ["{0;1}", ["2", "3"]]]);
    expect(stats).toEqual({ branchCount: 2, branchValueCountDomain: [1, 2], treeStructure: "tree", valueCount: 3, valueTypes: ["number"] });
  });

  // @lat: [[tests#Tests#Results#Plain text survives]]
  it("shows text that isn't JSON as it is", () => {
    const solution = toSolution("run", output({ "{0}": [{ type: "System.String", data: "0 To 1" }] }), null);
    expect(solution.nodeSolutionData.node.portSolutionData.port.dataTree.branches[0].values[0].value).toBe("0 To 1");
  });
});

describe("3D preview", () => {
  const mesh = (corners: number) => {
    const m = new rhino.Mesh();
    for (const [x, y] of [[0, 0], [2, 0], [2, 2], [0, 2]].slice(0, corners)) m.vertices().add(x!, y!, 1);
    if (corners === 4) m.faces().addQuadFace(0, 1, 2, 3);
    else m.faces().addTriFace(0, 1, 2);
    return (m as any).encode();
  };

  // @lat: [[tests#Tests#Results#Meshes load in NodePen's viewer]]
  it("packs meshes in the format that the viewer's own parser reads", async () => {
    const { batch } = toDisplayBatch(rhino, output({ "{0}": [item("Rhino.Geometry.Mesh", mesh(4)), item("Rhino.Geometry.Mesh", mesh(3))] }));
    const parsed = await parseMeshBatchObject(batch as any, { mergeByMaterial: false });
    expect(parsed).toHaveLength(2);
    // Both meshes keep their own vertices, although they share one block. Three's frame has Y up.
    for (const object of parsed) {
      object.geometry.computeBoundingBox();
      const { min, max } = object.geometry.boundingBox!;
      expect(Math.max(max.x - min.x, max.y - min.y, max.z - min.z)).toBeCloseTo(2);
    }
    expect(parsed[1]!.userData.metadata["nodepen:nodeInstanceId"]).toBe("node");
  });

  // @lat: [[tests#Tests#Results#Breps use the meshes from the sandbox]]
  it("draws a brep with the meshes that Compute made of it, and counts one without", () => {
    const tree = { "{0}": [item("Rhino.Geometry.Brep", {}), item("Rhino.Geometry.Brep", {})] };
    const { batch, skipped } = toDisplayBatch(rhino, output(tree, { meshes: [{ param: "RH_OUT:A", path: "{0}", index: 1, meshes: [mesh(4), mesh(3)] }] }));
    expect(batch!.groups[0]!.meshes.map((m) => m.id)).toEqual(["RH_OUT:A|{0}|1|0", "RH_OUT:A|{0}|1|1"]);
    expect(skipped).toBe(1);
  });

  // @lat: [[tests#Tests#Results#Curves and points]]
  it("samples curves, and places points where they are", () => {
    const points = new rhino.Point3dList();
    for (const [x, y] of [[0, 0], [5, 5], [10, 0]]) (points as any).add(x, y, 0);
    const curve = (rhino.NurbsCurve.create(false, 2, points as any) as any).encode();
    const { batch } = toDisplayBatch(rhino, output({ "{0}": [item("Rhino.Geometry.NurbsCurve", curve), item("Rhino.Geometry.Point3d", { X: 1, Y: 2, Z: 3 })] }));
    const [line, point] = batch!.items as any[];
    expect(line.points.slice(0, 3)).toEqual([0, 0, 0]);
    expect(line.points.at(-3)).toBeCloseTo(10);
    expect(point.position).toEqual({ X: 1, Y: 2, Z: 3 });
    expect(parseDisplayItems(batch!.items as any)).toHaveLength(2);
  });
});
