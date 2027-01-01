// Compares a student's script with the finished version: which components there are, how they are wired and what they
// hold. Where they are on the canvas and what their ids are doesn't matter.
import type { NodePenDocument, NodeTemplate } from "./nodepen";
import type { ComputeItem, SolveOutput } from "./runs";
import { parseData } from "./solution";

type Script = Pick<NodePenDocument, "nodes">;
export type Part = "components" | "connections" | "values";
/** How much of the finished version is there. Only numbers, so that a student can see it. */
export type Match = {
  placed: number; total: number; parts: Record<Part, { placed: number; total: number }>;
  /** How many of the finished version's outputs are worked out in the same way, however the script is laid out. */
  outputs: { placed: number; total: number };
};
/** What two runs say about one output. `unclear` is geometry that differs in its data, and can still be the same shape. */
export type Result = "same" | "different" | "unclear";
/** One output of the finished version. `nodeId` is the node in the student's script that stands for it. */
export type Output = { name: string; nodeId: string | null; isSame: boolean };
/** One thing that differs, in words, for the instructor. `nodeId` is a node in the student's script. */
export type Difference = { part: Part; kind: "missing" | "extra" | "changed"; nodeId: string | null; name: string; port: string | null; has: string[]; wants: string[] };

const RELAYS = ["b6236720-8d88-4289-93c3-ac4c99f9b97b", "00000000-d237-4592-bb5c-682ce98c9dce"];
/** Addition, Multiplication, Equality, Gate And, Gate Or and Distance, whose two inputs can be swapped. */
const SWAPPABLE = ["a0d62394-a118-422d-abb3-6af115c75b25", "ce46b74e-00c9-43c4-805a-193b69ea4a11", "5db0fb89-4f22-4f09-a777-fa5e55aed7ec", "040f195d-0b4e-4fe0-901f-fedb2fd3db15", "5cad70f9-5a53-4c5c-a782-54a479b4abe3", "93b8e93d-f932-402c-b435-84be04d87666"];
const SLIDERS = ["57da07bd-ecab-415d-9d86-af36d7073abc", "00000000-984c-4141-ab95-3491434e7569"];
const PANELS = ["59e0b89a-e487-49f8-bab8-b5bab16be14c", "00000000-1b2e-45d0-b808-a7806c466338"];
const ROUNDS = 10;
/** Above this many possible pairs, nodes are matched by what they hold, without looking around them. */
const MAX_PAIRS = 20_000;

// ---- Reading a script --------------------------------------------------------------------------------------

type Source = { node: Node; output: number };
/** A node's own value or setting. `key` is what has to be equal, and `text` what people read. */
type Held = { key: string; text: string };
type Input = { order: number; id: string; sources: Source[]; value: Held | null };
type Node = {
  id: string; type: string; raw: Record<string, any>; inputs: Input[]; consumers: { node: Node; input: number; output: number }[];
  /** What is set on the node itself or on a port, by where it is set. */
  settings: Map<string, Held & { port: string | null }>;
};

const normal = (value: unknown) => String(value ?? "").trim().split(",").map((part) => {
  const text = part.trim();
  const number = Number(text);
  return text && Number.isFinite(number) ? String(Number(number.toPrecision(9))) : /^(true|false)$/i.test(text) ? text.toLowerCase() : text;
}).join(",");
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

function valueOf(tree: any): Held | null {
  const branches = ((tree?.branches ?? []) as any[]).filter((branch) => branch.values?.length);
  const keys = branches.map((branch) => branch.values.map((value: any) => normal(value.value ?? value.fileId ?? value.sourceFileGuid ?? (value.geometry ? JSON.stringify(value.geometry) : value.description))));
  if (!keys.flat().some(Boolean)) return null;
  const isTree = branches.length > 1;
  return {
    key: JSON.stringify(keys.map((values, i) => (isTree ? [branches[i].path, values] : values))),
    text: short(branches.flatMap((branch) => branch.values.map((value: any) => String(value.value ?? value.description ?? "something"))).join(", ")),
  };
}

/** What a toggle, panel, list and so on is set to. The range of a slider isn't a value. */
function settingOf(configuration: any, isNote: boolean): Held | null {
  if (!configuration) return null;
  const { textContent, items, value, expression, toggles, source, graphType, grips, domain, r, g, b } = configuration;
  const held = (key: unknown, text: string) => ({ key: JSON.stringify(key), text: short(text) });
  if (typeof textContent === "string") return textContent.trim() && !isNote ? held(normal(textContent), textContent.trim()) : null;
  if (typeof value === "boolean") return held(value, value ? "True" : "False");
  if (typeof expression === "string") return held(expression.replace(/\s+/g, ""), expression);
  if (typeof source === "string") return source.trim() ? held(source.replace(/\s+$/gm, ""), "other code") : null;
  if (Array.isArray(items)) {
    const chosen = items.filter((item) => item.isSelected);
    return chosen.length ? held(chosen.map((item) => normal(item.expression)), chosen.map((item) => item.name).join(", ")) : null;
  }
  if (toggles) {
    const on = Object.keys(toggles).filter((name) => toggles[name]).sort();
    return on.length ? held(on, on.join(", ")) : null;
  }
  if (graphType) return held([graphType, grips, domain], `${graphType} graph`);
  if (grips) return held(grips, `${grips.length} colours`);
  return r === undefined ? null : held([r, g, b], `rgb(${r}, ${g}, ${b})`);
}

const flagsOf = (raw: Record<string, any>, port: string): string[] => [...(raw.portConfigurations?.[port]?.flags ?? [])].sort();
const isRelay = (raw: Record<string, any>) => RELAYS.includes(raw.templateId) && !["input", "output"].some((port) => flagsOf(raw, port).length);

/** A relay only passes a wire on, so the wire counts as if it weren't there. */
function read(script: Script): Node[] {
  const raws = new Map(Object.entries(script.nodes).filter(([, raw]) => !raw.status?.isProvisional));
  const nodes = new Map([...raws].filter(([, raw]) => !isRelay(raw)).map(([id, raw]): [string, Node] => [id, { id, type: raw.templateId, raw, inputs: [], consumers: [], settings: new Map() }]));
  const follow = (wires: any[] = [], seen = new Set<string>()): Source[] => wires.flatMap(({ nodeInstanceId: id, portInstanceId: port }) => {
    const node = nodes.get(id);
    if (node) return [{ node, output: node.raw.outputs?.[port] ?? 0 }];
    if (!raws.has(id) || seen.has(id)) return [];
    seen.add(id);
    return follow(raws.get(id)!.sources?.input, seen);
  });
  for (const node of nodes.values()) {
    for (const [id, order] of Object.entries(node.raw.inputs ?? {}) as [string, number][]) {
      const found = follow(node.raw.sources?.[id]);
      const sources = found.filter((source, i) => found.findIndex((other) => other.node === source.node && other.output === source.output) === i);
      node.inputs.push({ order, id, sources, value: sources.length ? null : valueOf(node.raw.values?.[id]) });
      for (const source of sources) source.node.consumers.push({ node, input: order, output: source.output });
    }
    node.inputs.sort((a, b) => a.order - b.order);
  }
  for (const node of nodes.values()) {
    const isWired = node.inputs.some((input) => input.sources.length);
    // A panel that leads nowhere is a note.
    const own = isWired ? null : settingOf(node.raw.nodeConfiguration, !node.consumers.length);
    const inner = isWired && node.raw.nodeConfiguration?.textContent === undefined ? settingOf(node.raw.nodeConfiguration, false) : own;
    if (inner) node.settings.set("own", { ...inner, port: null });
    if (node.raw.status?.isEnabled === false) node.settings.set("off", { key: "off", text: "Disabled", port: null });
    for (const side of ["inputs", "outputs"] as const) {
      for (const [id, order] of Object.entries(node.raw[side] ?? {}) as [string, number][]) {
        const flags = flagsOf(node.raw, id);
        if (flags.length) node.settings.set(`${side} ${order}`, { key: flags.join(), text: flags.join(", "), port: id });
      }
    }
  }
  return [...nodes.values()];
}

// ---- Which node is which -----------------------------------------------------------------------------------

const isSwappable = (node: Node) => SWAPPABLE.includes(node.type) && node.inputs.length === 2;
/** Where a wire ends. The same for both inputs of a component where they can be swapped. */
const endOf = (node: Node, input: number) => (isSwappable(node) ? 0 : input);

/** From 0 to 1: how much of two lists goes together, when each item takes the best of the other list. */
function overlap<T>(mine: T[], theirs: T[], alike: (a: T, b: T) => number) {
  if (!mine.length && !theirs.length) return 1;
  const best = (of: number[]) => of.reduce((most, value) => Math.max(most, value), 0);
  return (mine.reduce((sum, a) => sum + best(theirs.map((b) => alike(a, b))), 0) + theirs.reduce((sum, b) => sum + best(mine.map((a) => alike(a, b))), 0)) / (mine.length + theirs.length);
}
const holds = (node: Node) => [
  ...node.inputs.filter((input) => input.value).map((input) => `${endOf(node, input.order)} ${input.value!.key}`),
  ...[...node.settings].map(([where, { key }]) => `${where} ${key}`),
];

/**
 * Pairs nodes of the same type that look most alike: by what they hold, and by what is around them, which spreads one
 * wire further each round. Where several look the same, the one beside a pair that is already made goes first. Every
 * node gets a partner if one of its type is left.
 */
// @lat: [[courses#Courses#Comparing scripts#Pairs]]
function pairUp(work: Node[], finished: Node[]) {
  type Pair = { a: Node; b: Node; own: number; score: number; near: number };
  const byType = Map.groupBy(finished, (node) => node.type);
  const pairs: Pair[] = [];
  const of = new Map<Node, Map<Node, Pair>>();
  for (const a of work) {
    const held = holds(a);
    const row = new Map<Node, Pair>();
    for (const b of byType.get(a.type) ?? []) {
      // Students start from a copy, so the same id says something. Not much, as they can use a node for something else.
      const pair: Pair = { a, b, own: overlap(held, holds(b), (x, y) => Number(x === y)) + (a.id === b.id ? 0.02 : 0), score: 0, near: 0 };
      pair.score = pair.own;
      pairs.push(pair);
      row.set(b, pair);
    }
    of.set(a, row);
  }
  const isSmall = pairs.length <= MAX_PAIRS;
  const scoreOf = (a: Node, b: Node) => of.get(a)?.get(b)?.score ?? 0;
  const wiresIn = new Map([...work, ...finished].map((node) => [node, node.inputs.flatMap((input) => input.sources.map((source) => ({ ...source, input: endOf(node, input.order) })))]));
  for (let round = 0; isSmall && round < ROUNDS; round++) {
    const next = pairs.map(({ a, b, own }) => {
      const before = overlap(wiresIn.get(a)!, wiresIn.get(b)!, (x, y) => (x.input === y.input && x.output === y.output ? 0.5 + scoreOf(x.node, y.node) / 2 : 0));
      const after = overlap(a.consumers, b.consumers, (x, y) => (endOf(x.node, x.input) === endOf(y.node, y.input) && x.output === y.output ? 0.5 + scoreOf(x.node, y.node) / 2 : 0));
      return (own + before + after) / 3;
    });
    next.forEach((score, i) => { pairs[i]!.score = score; });
  }
  for (const pair of pairs) pair.score = Math.round(pair.score * 1e6);

  const partner = new Map<Node, Node>();
  const taken = new Set<Node>();
  let left = pairs.sort((x, y) => y.score - x.score);
  while (left.length) {
    let best = left[0]!;
    for (const pair of left) {
      if (pair.score < best.score) break;
      if (pair.near > best.near) best = pair;
    }
    const { a, b } = best;
    partner.set(b, a);
    taken.add(a).add(b);
    if (!isSmall) {
      // Sorted already, so the first free one is always the best.
      for (const pair of left) if (!taken.has(pair.a) && !taken.has(pair.b)) { partner.set(pair.b, pair.a); taken.add(pair.a).add(pair.b); }
      break;
    }
    left = left.filter((pair) => pair.a !== a && pair.b !== b);
    const nudge = (x: Node, y: Node) => { const pair = of.get(x)?.get(y); if (pair) pair.near++; };
    for (const x of wiresIn.get(a)!) for (const y of wiresIn.get(b)!) if (x.input === y.input && x.output === y.output) nudge(x.node, y.node);
    for (const x of a.consumers) for (const y of b.consumers) if (endOf(x.node, x.input) === endOf(y.node, y.input) && x.output === y.output) nudge(x.node, y.node);
  }
  return partner;
}

// ---- What a script works out -------------------------------------------------------------------------------

/** What a script gives: the nodes that lead nowhere. A panel at the end only shows what comes in, so that counts instead. */
function endsOf(nodes: Node[]): { node: Node; outputs: number[] }[] {
  const last = nodes.filter((node) => !node.consumers.length);
  const fed = last.filter((node) => node.inputs.some((input) => input.sources.length));
  const isNote = (node: Node) => PANELS.includes(node.type);
  const ends = (fed.length ? fed : last.filter((node) => !isNote(node))).flatMap((node) =>
    isNote(node) ? node.inputs.flatMap((input) => input.sources.map((source) => ({ node: source.node, outputs: [source.output] })))
      : [{ node, outputs: (Object.values(node.raw.outputs ?? {}) as number[]).sort((a, b) => a - b) }]);
  return ends.filter((end, i) => ends.findIndex((other) => other.node === end.node && other.outputs.join() === end.outputs.join()) === i);
}

/** A slider, toggle or panel that only holds a value is the same as typing that value into the input. */
function constantOf(node: Node): string | null {
  if (node.inputs.some((input) => input.sources.length) || [...node.settings.keys()].some((where) => where !== "own")) return null;
  if (SLIDERS.includes(node.type)) return node.inputs[0]?.value?.key ?? null;
  const { value, textContent } = node.raw.nodeConfiguration ?? {};
  if (typeof value === "boolean") return JSON.stringify([[String(value)]]);
  return PANELS.includes(node.type) && typeof textContent === "string" && !textContent.includes("\n") ? JSON.stringify([[normal(textContent)]]) : null;
}

/**
 * Gives each node a number for what it works out: its component and settings, and what goes into each input, all the way
 * back. Nodes of both scripts with the same number give the same, also if one script shares a slider and the other has two.
 */
// @lat: [[courses#Courses#Comparing scripts#Outputs]]
function meaningsOf(...scripts: Node[][]) {
  const numbers = new Map<string, number>();
  const meanings = new Map<Node, number>();
  const numberOf = (text: string) => numbers.get(text) ?? (numbers.set(text, numbers.size), numbers.size - 1);
  for (const nodes of scripts) {
    const waiting = new Map(nodes.map((node) => [node, new Set(node.inputs.flatMap((input) => input.sources.map((source) => source.node))).size]));
    const ready = nodes.filter((node) => !waiting.get(node));
    for (let node = ready.pop(); node; node = ready.pop()) {
      const constant = constantOf(node);
      const inputs = node.inputs.map(({ sources, value }) => (sources.length
        ? sources.map((source) => (constantOf(source.node) ? `=${constantOf(source.node)}` : `${meanings.get(source.node)}.${source.output}`)).sort()
        : value ? [`=${value.key}`] : []));
      // By number, so that an input that one script doesn't have is the same as an empty one.
      const filled = isSwappable(node) ? inputs.map((input) => JSON.stringify(input)).sort() : node.inputs.flatMap(({ order }, i) => (inputs[i]!.length ? [[order, inputs[i]]] : []));
      const settings = [...node.settings].map(([where, { key }]) => [where, key]).sort();
      meanings.set(node, numberOf(constant ? `=${constant}` : JSON.stringify([node.type, filled, settings])));
      for (const next of new Set(node.consumers.map((consumer) => consumer.node))) {
        const left = waiting.get(next)! - 1;
        waiting.set(next, left);
        if (!left) ready.push(next);
      }
    }
    // Nodes in a circle work nothing out, and are like no other.
    for (const node of nodes) if (!meanings.has(node)) meanings.set(node, -1 - meanings.size);
  }
  return meanings;
}

// ---- Comparing -----------------------------------------------------------------------------------------------

/** Null when there is nothing to compare with. `templates` are only for the names in the differences. */
// @lat: [[courses#Courses#Comparing scripts]]
export function compareScripts(work: Script, finished: Script | undefined, templates: NodeTemplate[] = []): { match: Match; outputs: Output[]; differences: Difference[] } | null {
  const [mine, goal] = [read(work), read(finished ?? { nodes: {} })];
  if (!goal.length) return null;
  const partner = pairUp(mine, goal);
  const names = new Map(templates.map((template) => [template.guid, template]));
  const nameOf = (node: Node) => names.get(node.type)?.name ?? (node.type === "cluster" ? "Cluster" : "Unknown component");
  /** With what it holds, to tell one slider from another. */
  const describe = (node: Node) => {
    const held = node.inputs.length === 1 && node.inputs[0]!.value ? node.inputs[0]!.value.text : node.settings.get("own")?.text;
    return held ? `${nameOf(node)} (${held})` : nameOf(node);
  };
  const portOf = (node: Node, side: "inputs" | "outputs", id: string) => {
    const { label, templateIndex } = node.raw.portConfigurations?.[id] ?? {};
    const order: number = node.raw[side][id];
    return label || (templateIndex === null ? undefined : names.get(node.type)?.[side]?.[templateIndex ?? order]?.name) || `${side === "inputs" ? "Input" : "Output"} ${order + 1}`;
  };
  const sourceText = ({ node, output }: Source) => {
    const outputs = Object.entries(node.raw.outputs ?? {}) as [string, number][];
    const port = outputs.length > 1 ? outputs.find(([, order]) => order === output)?.[0] : undefined;
    return port ? `${describe(node)}, ${portOf(node, "outputs", port)}` : describe(node);
  };

  const parts: Match["parts"] = { components: { placed: 0, total: 0 }, connections: { placed: 0, total: 0 }, values: { placed: 0, total: 0 } };
  const count = (part: Part, isThere: boolean) => { parts[part].total++; if (isThere) parts[part].placed++; };
  const differences: Difference[] = [];
  const isSame = (a: Input | undefined, b: Input | undefined) => {
    const [has, wants] = [a?.sources ?? [], b?.sources ?? []];
    return has.length === wants.length && wants.every((want) => has.some((one) => one.node === partner.get(want.node) && one.output === want.output)) && a?.value?.key === b?.value?.key;
  };

  for (const b of goal) {
    const a = partner.get(b);
    count("components", !!a);
    if (!a) differences.push({ part: "components", kind: "missing", nodeId: null, name: describe(b), port: null, has: [], wants: [] });

    const orders = [...new Set([...b.inputs, ...(a?.inputs ?? [])].map((input) => input.order))].sort((x, y) => x - y);
    const at = (node: Node | undefined, order: number) => node?.inputs.find((input) => input.order === order);
    const rightAs = (order: (order: number) => number) => orders.filter((one) => isSame(at(a, order(one)), at(b, one))).length;
    const swapped = (order: number) => 1 - order;
    const toMine = a && isSwappable(a) && isSwappable(b) && rightAs(swapped) > rightAs((order) => order) ? swapped : (order: number) => order;
    for (const order of orders) {
      const [has, wants] = [at(a, toMine(order)), at(b, order)];
      const same = !!a && isSame(has, wants);
      const part = wants?.sources.length || (!wants?.value && has?.sources.length) ? "connections" : "values";
      if (wants?.sources.length || wants?.value) count(part, same);
      if (!a || same) continue;
      const textOf = (input?: Input) => (input?.sources.length ? input.sources.map(sourceText) : input?.value ? [input.value.text] : []);
      const port = has ? portOf(a, "inputs", has.id) : portOf(b, "inputs", wants!.id);
      // A slider has one port, which isn't on the canvas.
      const [now, then] = [textOf(has), textOf(wants)];
      // Such as two sliders with the same value, of which the other one belongs here.
      const isLookalike = now.join() === then.join();
      differences.push({ part, kind: "changed", nodeId: a.id, name: nameOf(a), port: a.inputs.length > 1 ? port : null, has: now, wants: isLookalike ? then.map((text) => `another ${text}`) : then });
    }

    const settings = new Map([...(a?.settings ?? [])].map(([where, set]) => [where.replace(/^inputs (\d+)$/, (_, order) => `inputs ${toMine(Number(order))}`), set]));
    for (const where of new Set([...b.settings.keys(), ...settings.keys()])) {
      const [has, wants] = [settings.get(where), b.settings.get(where)];
      if (wants) count("values", has?.key === wants.key);
      if (!a || has?.key === wants?.key) continue;
      const [node, set] = has ? [a, has] : [b, wants!];
      differences.push({ part: "values", kind: "changed", nodeId: a.id, name: nameOf(a), port: set.port && portOf(node, where.startsWith("inputs") ? "inputs" : "outputs", set.port), has: has ? [has.text] : [], wants: wants ? [wants.text] : [] });
    }
  }
  const used = new Set(partner.values());
  for (const a of mine) if (!used.has(a)) differences.push({ part: "components", kind: "extra", nodeId: a.id, name: describe(a), port: null, has: [], wants: [] });

  const sum = (key: "placed" | "total") => Object.values(parts).reduce((all, part) => all + part[key], 0);
  const meanings = meaningsOf(mine, goal);
  const outputs = endsOf(goal).map(({ node, outputs: ports }): Output => {
    // Not only at the end of the student's script, because they may have gone on from there.
    const same = mine.find((other) => meanings.get(other) === meanings.get(node));
    const port = ports.length === 1 ? ports[0]! : null;
    return { name: port === null ? describe(node) : sourceText({ node, output: port }), nodeId: (same ?? partner.get(node))?.id ?? null, isSame: !!same };
  });
  return { match: { placed: sum("placed"), total: sum("total"), parts, outputs: { placed: outputs.filter((output) => output.isSame).length, total: outputs.length } }, outputs, differences };
}

// ---- Comparing what came out ---------------------------------------------------------------------------------

/** Equal apart from rounding. Null when it can't be told, because Rhino's own geometry is one block of data. */
function isAlike(a: unknown, b: unknown): boolean | null {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return a === b;
  if ("archive3dm" in a && "archive3dm" in b) return (a as any).data === (b as any).data || null;
  const [keys, others] = [Object.keys(a), Object.keys(b)];
  return keys.length === others.length && all(keys.map((key) => key in b && isAlike((a as any)[key], (b as any)[key])));
}
const all = (answers: (boolean | null)[]) => (answers.includes(false) ? false : answers.includes(null) ? null : true);
const TYPES = /Int32$|Int64$|Single$/;
const sameType = (a: string, b: string) => a.replace(TYPES, "Double") === b.replace(TYPES, "Double");

/** Each output of the finished version, in the order of `outputs`, against what the last run of the student gave. */
// @lat: [[courses#Courses#Comparing scripts#Results]]
export function compareResults(work: { script: Script; output: SolveOutput }, finished: { script: Script; output: SolveOutput }): Result[] {
  const valuesIn = ({ script, output }: typeof work) => {
    const values = new Map(output.values?.map((value) => [value.ParamName, value.InnerTree]));
    const addresses = new Map(output.outputs?.map((item) => [`${item.nodeInstanceId} ${item.portInstanceId}`, item.name]));
    return endsOf(read(script)).map(({ node, outputs }) => outputs.map((order) => {
      const port = Object.entries(node.raw.outputs as Record<string, number>).find(([, other]) => other === order)![0];
      const tree = values.get(addresses.get(`${node.id} ${port}`) ?? "");
      // How values are grouped matters, and what the groups are called doesn't.
      return Object.values(tree ?? {}).filter((branch) => branch.length);
    }));
  };
  const isSameTree = (a: ComputeItem[][], b: ComputeItem[][]) =>
    a.length === b.length && all(a.map((branch, i) => branch.length === b[i]!.length && all(branch.map((item, j) => sameType(item.type, b[i]![j]!.type) && isAlike(parseData(item.data), parseData(b[i]![j]!.data))))));
  const mine = valuesIn(work);
  return valuesIn(finished).map((goal) => {
    // Nothing came out of it, so there is nothing to be the same.
    if (!goal.flat(2).length) return "unclear";
    const answers = mine.filter((ports) => ports.length === goal.length).map((ports) => all(ports.map((tree, i) => isSameTree(tree, goal[i]!))));
    return answers.includes(true) ? "same" : answers.includes(null) ? "unclear" : "different";
  });
}
