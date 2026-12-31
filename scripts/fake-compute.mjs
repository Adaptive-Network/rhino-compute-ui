// A stand-in for Rhino.Compute, for working on the app without Rhino. It solves nothing: it reads which outputs the
// Grasshopper file asks for, and answers each with sample data of a fitting type, in Compute's own format.
//   pnpm fake-compute     then start the app with LOCAL_COMPUTE_URL=http://localhost:6500
import { createServer } from "node:http";
import rhino3dm from "rhino3dm";

const rhino = await rhino3dm();
const port = Number(process.env.PORT ?? 6500);

const item = (type, value) => ({ type, data: typeof value === "string" ? value : JSON.stringify(value) });
const point = (X, Y, Z) => ({ X, Y, Z });
const range = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const plane = { Origin: point(0, 0, 0), XAxis: point(1, 0, 0), YAxis: point(0, 1, 0), ZAxis: point(0, 0, 1) };

const curve = () => {
  const points = new rhino.Point3dList();
  for (const [x, y, z] of [[0, 0, 0], [10, 0, 5], [10, 10, 0], [0, 10, 5]]) points.add(x, y, z);
  return rhino.NurbsCurve.create(false, 3, points).encode();
};
const brep = () => new rhino.Sphere([0, 0, 5], 5).toBrep().encode();
const mesh = () => {
  const box = new rhino.Mesh();
  for (const [x, y, z] of [[0, 0, 0], [8, 0, 0], [8, 8, 0], [0, 8, 0], [4, 4, 9]]) box.vertices().add(x, y, z);
  box.faces().addQuadFace(3, 2, 1, 0);
  for (const i of [0, 1, 2, 3]) box.faces().addTriFace(i, (i + 1) % 4, 4);
  box.normals().computeNormals();
  return box.encode();
};

// What the NodePen Library component would list: two plugin components, of which one is marked for NodePen.
const pluginComponent = (guid, name, isMarked) => ({
  guid, name, nickName: name, description: `${name}, from the stand-in Compute`, keywords: isMarked ? ["NodePen"] : [], libraryName: "Sample Plugin",
  category: "Sample", subcategory: "Tools", isObsolete: false, isHidden: false, isPlugin: true, isMarked, toggles: [],
  inputs: [{ __order: 0, __direction: "input", name: "Count", nickName: "C", description: "How many", typeName: "integer", keywords: [], isOptional: true, access: "item", defaultValue: "5" }],
  outputs: [{ __order: 0, __direction: "output", name: "Points", nickName: "P", description: "The points", typeName: "point", keywords: [], isOptional: false, access: "list" }],
});
const library = JSON.stringify([pluginComponent("11111111-aaaa-4bbb-8ccc-000000000001", "Scatter", true), pluginComponent("11111111-aaaa-4bbb-8ccc-000000000002", "Scatter Debug", false)]);

const samples = [
  [/^library$/i, () => [item("System.String", JSON.stringify(library))]],
  [/point/i, () => range(5, (i) => item("Rhino.Geometry.Point3d", point(i * 2, i, 0)))],
  [/vector/i, () => [item("Rhino.Geometry.Vector3d", point(0, 0, 1))]],
  [/^line/i, () => [item("Rhino.Geometry.Line", { From: point(0, 0, 0), To: point(10, 5, 0) })]],
  [/circle/i, () => [item("Rhino.Geometry.Circle", { Radius: 6, Plane: plane })]],
  [/rectangle/i, () => [item("Rhino.Geometry.Rectangle3d", { Plane: plane, X: { T0: 0, T1: 8 }, Y: { T0: 0, T1: 4 } })]],
  [/curve/i, () => [item("Rhino.Geometry.NurbsCurve", curve())]],
  [/brep|surface/i, () => [item("Rhino.Geometry.Brep", brep())]],
  [/mesh/i, () => [item("Rhino.Geometry.Mesh", mesh())]],
  [/^box/i, () => [item("Rhino.Geometry.Box", { Plane: plane, X: { T0: 0, T1: 4 }, Y: { T0: 0, T1: 6 }, Z: { T0: 0, T1: 3 } })]],
  [/toggle|boolean/i, () => [item("System.Boolean", true)]],
  [/series|result|slider|number/i, () => range(8, (i) => item("System.Double", i * 2.5))],
];

const solve = ({ algo }) => {
  const ghx = Buffer.from(algo, "base64").toString();
  const names = [...new Set([...ghx.matchAll(/>(RH_OUT:[^<]+)</g)].map((match) => match[1]))];
  return {
    values: names.map((ParamName) => ({
      ParamName,
      InnerTree: { "{0}": (samples.find(([pattern]) => pattern.test(ParamName.slice(7)))?.[1] ?? (() => [item("System.String", "sample")]))() },
    })),
    errors: [],
    warnings: ["This is the stand-in Compute: these results are samples."],
  };
};

const sphereMesh = () => {
  const [columns, rows] = [24, 12];
  const result = new rhino.Mesh();
  for (let r = 0; r <= rows; r++) for (let c = 0; c < columns; c++) {
    const [a, b] = [(c / columns) * 2 * Math.PI, (r / rows) * Math.PI];
    result.vertices().add(5 * Math.sin(b) * Math.cos(a), 5 * Math.sin(b) * Math.sin(a), 5 + 5 * Math.cos(b));
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const next = (c + 1) % columns;
    result.faces().addQuadFace(r * columns + c, (r + 1) * columns + c, (r + 1) * columns + next, r * columns + next);
  }
  return result.encode();
};

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const send = (status, body) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  if (request.url === "/healthcheck") return send(200, "Healthy");
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (request.url === "/grasshopper") return send(200, solve(body));
    if (request.url.startsWith("/rhino/geometry/mesh/createfrombrep-brep")) return send(200, body.map(() => [sphereMesh()]));
    send(404, `The stand-in Compute has no ${request.url}`);
  } catch (error) {
    send(500, String(error));
  }
}).listen(port, () => console.log(`stand-in Compute on http://localhost:${port}`));
