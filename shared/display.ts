// Builds the file that NodePen's 3D view loads: a "display batch" of @selvajs/visualization. Curves and points are
// JSON items, and meshes share one binary block (SLVA, version 1). Rhino's own JSON is read with rhino3dm.
import type { RhinoModule } from "rhino3dm";
import type { ComputeItem, SolveOutput } from "./runs";
import { parseData, typeOf } from "./solution";

type Vector = [number, number, number];
type Mesh = { vertices: number[]; indices: number[] };
type Shape = { points: Vector } | { curve: Vector[] } | { mesh: Mesh };

const COLOR = "#7bbfa5";
const SEGMENTS = 64;

const xyz = (p: any): Vector => [p.X, p.Y, p.Z];
const inPlane = (plane: any, x: number, y: number, z = 0): Vector => {
  const [o, a, b, c] = [plane.Origin, plane.XAxis, plane.YAxis, plane.ZAxis].map(xyz) as [Vector, Vector, Vector, Vector];
  return [0, 1, 2].map((i) => o[i]! + a[i]! * x + b[i]! * y + c[i]! * z) as Vector;
};

function readMesh(mesh: any): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const [points, faces] = [mesh.vertices(), mesh.faces()];
  for (let i = 0; i < points.count; i++) vertices.push(...(points.get(i) as Vector));
  for (let i = 0; i < faces.count; i++) {
    const [a, b, c, d] = faces.get(i) as [number, number, number, number];
    indices.push(a, b, c);
    if (c !== d) indices.push(a, c, d);
  }
  return { vertices, indices };
}

const boxMesh = ({ Plane, X, Y, Z }: any): Mesh => ({
  vertices: [Z.T0, Z.T1].flatMap((z) => [[X.T0, Y.T0], [X.T1, Y.T0], [X.T1, Y.T1], [X.T0, Y.T1]].flatMap(([x, y]) => inPlane(Plane, x, y, z))),
  indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});

function readShape(rhino: RhinoModule, { type, data }: ComputeItem): Shape | null {
  const value = parseData(data) as any;
  switch (typeOf(type)) {
    case "point":
      return { points: xyz(value) };
    case "line":
      return { curve: [xyz(value.From), xyz(value.To)] };
    case "circle":
      return { curve: Array.from({ length: SEGMENTS + 1 }, (_, i) => (i / SEGMENTS) * 2 * Math.PI).map((a) => inPlane(value.Plane, value.Radius * Math.cos(a), value.Radius * Math.sin(a))) };
    case "rectangle":
      return { curve: [[value.X.T0, value.Y.T0], [value.X.T1, value.Y.T0], [value.X.T1, value.Y.T1], [value.X.T0, value.Y.T1], [value.X.T0, value.Y.T0]].map(([x, y]) => inPlane(value.Plane, x, y)) };
    case "box":
      return { mesh: boxMesh(value) };
  }
  if (!value?.archive3dm) return null;
  const object = rhino.CommonObject.decode(value) as any;
  if (!object) return null;
  try {
    if (object instanceof rhino.Mesh) return { mesh: readMesh(object) };
    if (object instanceof rhino.Curve) {
      const [from, to] = object.domain as unknown as [number, number];
      return { curve: Array.from({ length: SEGMENTS + 1 }, (_, i) => object.pointAt(from + ((to - from) * i) / SEGMENTS) as Vector) };
    }
    return null;
  } finally {
    object.delete();
  }
}

/** One vertex block and one index block, with a header that says where each mesh is. Indices count from its first vertex block entry. */
function packMeshes(meshes: (Mesh & Identity)[]) {
  let [vertexStart, indexStart] = [0, 0];
  const entries = meshes.map(({ vertices, indices, ...identity }) => {
    const entry = { ...identity, vertexStart, vertexCount: vertices.length / 3, indexStart, indexCount: indices.length };
    vertexStart += entry.vertexCount;
    indexStart += entry.indexCount;
    return entry;
  });
  const groups = [{ materialId: 0, meshes: entries }];
  const materials = [{ color: COLOR, metalness: 0, roughness: 0.8, opacity: 1, transparent: false }];

  const HEADER = 12 + 4 + 48 + 4; // magic, version, no metadata; flags; origin and scale; vertex count
  const view = new DataView(new ArrayBuffer(HEADER + vertexStart * 12 + 4 + indexStart * 4));
  let offset = 0;
  const uint = (value: number) => (view.setUint32(offset, value, true), (offset += 4));
  const float = (value: number) => (view.setFloat32(offset, value, true), (offset += 4));
  uint(0x41564c53); // "SLVA"
  uint(1);
  uint(0);
  uint(1); // Vertices are plain floats, so origin and scale do nothing.
  for (const value of [0, 0, 0, 1, 1, 1]) (view.setFloat64(offset, value, true), (offset += 8));
  uint(vertexStart);
  for (const mesh of meshes) mesh.vertices.forEach(float);
  uint(indexStart);
  meshes.forEach((mesh, i) => mesh.indices.forEach((index) => uint(index + entries[i]!.vertexStart)));

  const bytes = new Uint8Array(view.buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { groups, materials, compressedData: btoa(binary) };
}

type Identity = { id: string; name: string; layer: string; metadata: Record<string, string> };

/** The display batch for a run's geometry, or null when there is none. `skipped` counts geometry without a preview. */
// @lat: [[runs#Runs#Results#3D preview]]
export function toDisplayBatch(rhino: RhinoModule, output: SolveOutput) {
  const items: object[] = [];
  const meshes: (Mesh & Identity)[] = [];
  const surfaces = new Map(output.meshes?.map((entry) => [`${entry.param}|${entry.path}|${entry.index}`, entry.meshes]));
  let skipped = 0;

  for (const { ParamName, InnerTree } of output.values ?? []) {
    const address = output.outputs?.find((item) => item.name === ParamName);
    for (const [path, branch] of Object.entries(InnerTree)) {
      branch.forEach((item, index) => {
        const key = `${ParamName}|${path}|${index}`;
        // The editor finds the node and port of an object by these, for selecting and hiding.
        const metadata = {
          "nodepen:nodeInstanceId": address?.nodeInstanceId ?? "",
          "nodepen:portInstanceId": address?.portInstanceId ?? "",
          "nodepen:branchPath": path,
          "nodepen:branchEntryIndex": String(index),
        };
        const identity = { id: key, name: ParamName.replace(/^RH_OUT:/, ""), layer: "Results", metadata };
        const name = typeOf(item.type);
        const ready = surfaces.get(key);
        try {
          const shapes = ready
            ? ready.map((mesh) => (mesh ? readShape(rhino, { type: "Rhino.Geometry.Mesh", data: JSON.stringify(mesh) }) : null))
            : [readShape(rhino, item)];
          shapes.forEach((shape, part) => {
            const own = shapes.length > 1 ? { ...identity, id: `${key}|${part}` } : identity;
            if (shape && "points" in shape) items.push({ ...own, kind: "point", color: COLOR, position: { X: shape.points[0], Y: shape.points[1], Z: shape.points[2] } });
            else if (shape && "curve" in shape) items.push({ ...own, kind: "curve", color: COLOR, width: 2, points: shape.curve.flat() });
            else if (shape) meshes.push({ ...own, ...shape.mesh });
            else if (["brep", "subd", "extrusion", "mesh", "curve"].includes(name)) skipped++;
          });
        } catch {
          skipped++;
        }
      });
    }
  }

  if (!items.length && !meshes.length) return { batch: null, skipped };
  const packed = meshes.length ? packMeshes(meshes) : { groups: [], materials: [], compressedData: "" };
  return { batch: { ...packed, items }, skipped };
}
