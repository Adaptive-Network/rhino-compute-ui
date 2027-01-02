import { applyInstructions, getInstructionNodes, getInstructionsBetween } from "@adaptive-network/nodepen-core";
import type { Document, Instruction, NodeTemplate } from "@adaptive-network/nodepen-core";

type Connect = Extract<Instruction, { type: "connect" }>;
type Nodes = Document["nodes"];

/** The sources of the input that a wire goes to, and which of them the wire is. */
function inputOf({ from, to }: Connect, nodes: Nodes) {
  const portOf = (ports: Record<string, number> | undefined, index: number) => Object.entries(ports ?? {}).find(([, order]) => order === index)?.[0];
  const sources = nodes[to.id]?.sources[portOf(nodes[to.id]?.inputs, to.index) ?? ""] ?? [];
  const output = portOf(nodes[from.id]?.outputs, from.index);
  return { sources, hasWire: sources.some((source) => source.nodeInstanceId === from.id && source.portInstanceId === output) };
}
const isSameWire = (a: Instruction, b: Instruction) =>
  a.type === "connect" && b.type === "connect" && a.from.id === b.from.id && a.from.index === b.from.index && a.to.id === b.to.id && a.to.index === b.to.index;

/**
 * The list after an edit in the builder: what the instructor added becomes new instructions, and what they took away
 * takes its own along. A wire that another one replaced stays, because students can do both in turn. `searched` are the
 * nodes that they added with a double click on the canvas, which the script itself doesn't tell.
 */
// @lat: [[courses#Courses#Instructions#Builder]]
export function recordInstructions(list: Instruction[], before: Document, after: Document, searched?: ReadonlySet<string>): Instruction[] {
  const isGone = (id: string) => !!before.nodes[id] && !after.nodes[id];
  const kept = list.filter((item) => {
    if (item.type === "add" ? isGone(item.node.id) : getInstructionNodes(item).some(({ id }) => isGone(id))) return false;
    if (item.type !== "connect") return true;
    const [old, now] = [inputOf(item, before.nodes), inputOf(item, after.nodes)];
    return !old.hasWire || now.hasWire || now.sources.some((source) => !old.sources.some((other) => other.nodeInstanceId === source.nodeInstanceId && other.portInstanceId === source.portInstanceId));
  }).map((item) => {
    const position = item.type === "add" && after.nodes[item.node.id]?.position;
    return position ? { ...item, position: { ...position } } : item;
  });
  return [...kept, ...getInstructionsBetween(before, after).filter((item) => !kept.some((other) => isSameWire(item, other)))
    .map((item) => (item.type === "add" && searched?.has(item.node.id) ? { ...item, via: "search" as const } : item))];
}

/** Without one instruction, and without those about the component that it adds. */
export function removeInstruction(list: Instruction[], id: string) {
  const removed = list.find((item) => item.id === id);
  const node = removed?.type === "add" ? removed.node.id : null;
  return list.filter((item) => item !== removed && !getInstructionNodes(item).some((needed) => needed.id === node));
}

/** Whether everything that an instruction is about is there by then, from the start or added by an earlier one. */
export function isPossible(list: Instruction[], index: number, start: Document) {
  const added = new Set(list.slice(0, index).flatMap((item) => (item.type === "add" ? [item.node.id] : [])));
  return getInstructionNodes(list[index]!).every(({ id }) => start.nodes[id] || added.has(id));
}

/** The script once a student has followed the list, with everything where it is in `current`. */
export function followInstructions(start: Document, list: Instruction[], templates: NodeTemplate[], current?: Document): Document {
  const followed = applyInstructions(start, list, templates);
  for (const [id, node] of Object.entries(followed.nodes)) node.position = { ...(current?.nodes[id]?.position ?? node.position) };
  return followed;
}
