import type { Document, DocumentNode, Instruction } from "@adaptive-network/nodepen-core";
import { expect, it, vi } from "vitest";
import * as input from "../server/utils/input";
import { isPossible, recordInstructions, removeInstruction } from "../shared/instructions";

vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));

const node = (id: string, sources: string[] = [], x = 0) => ({
  instanceId: id, templateId: `t-${id}`, position: { x, y: 0 }, status: { isProvisional: false },
  inputs: { [`${id}-in`]: 0 }, outputs: { [`${id}-out`]: 0 }, sources: { [`${id}-in`]: sources.map((from) => ({ nodeInstanceId: from, portInstanceId: `${from}-out` })) },
}) as unknown as DocumentNode;
const script = (...nodes: DocumentNode[]) => ({ nodes: Object.fromEntries(nodes.map((item) => [item.instanceId, item])) }) as unknown as Document;
const words = (list: Instruction[]) => list.map((item) => (item.type === "add" ? `add ${item.node.id}` : item.type === "connect" ? `${item.from.id} to ${item.to.id}` : `click ${item.node.id}`));

const start = script(node("a"), node("b"));
const click: Instruction = { id: "click", type: "click", node: { id: "a", templateId: "t-a" }, port: { direction: "output", index: 0 } };

// @lat: [[tests#Tests#Courses#Recording instructions]]
it("turns edits into instructions, and takes them out again", () => {
  const withC = script(node("a"), node("b"), node("c"));
  let list = recordInstructions([click], start, withC);
  expect(words(list)).toEqual(["click a", "add c"]);
  const wired = script(node("a"), node("b"), node("c", ["a"]));
  list = recordInstructions(list, withC, wired);
  expect(words(list)).toEqual(["click a", "add c", "a to c"]);
  // The script doesn't tell how a component was added, so the builder does.
  expect(recordInstructions([click], start, withC, new Set(["c"]))[1]).toMatchObject({ type: "add", via: "search" });
  // Moving isn't something to do, but it is where the component goes.
  const moved = script(node("a"), node("b"), node("c", ["a"], 300));
  const after = recordInstructions(list, wired, moved);
  expect(words(after)).toEqual(words(list));
  expect(after[1]).toMatchObject({ position: { x: 300, y: 0 } });
  // A wire that takes the place of another one is a second thing to do. One that is only removed is not.
  const replaced = script(node("a"), node("b"), node("c", ["b"]));
  expect(words(recordInstructions(list, wired, replaced))).toEqual(["click a", "add c", "a to c", "b to c"]);
  expect(words(recordInstructions(list, wired, withC))).toEqual(["click a", "add c"]);
  expect(words(recordInstructions(list, wired, start))).toEqual(["click a"]);
  expect(words(recordInstructions(list, wired, script(node("b"), node("c"))))).toEqual(["add c"]);
  // From the list: what needs the component goes along, and what comes too early is noticed.
  expect(words(removeInstruction(list, list[1]!.id))).toEqual(["click a"]);
  expect(list.map((_, index) => isPossible(list, index, start))).toEqual([true, true, true]);
  const swapped = [list[2]!, list[1]!];
  expect(swapped.map((_, index) => isPossible(swapped, index, start))).toEqual([false, true]);
});

// @lat: [[tests#Tests#Courses#Valid instructions]]
it("accepts only instructions, and nothing else in them", () => {
  const end = (id: string) => ({ id, templateId: "t", index: 1 });
  const list = [click, { id: "2", type: "add", text: "Your turn", via: "search", node: { id: "c", templateId: "t" }, position: { x: 1, y: 2 } }, { id: "3", type: "connect", from: end("a"), to: end("c") }];
  expect(input.toInstructions(list)).toEqual(list);
  expect(input.toInstructions([{ ...click, html: "<script>" }])).toEqual([click]);
  for (const bad of [null, {}, [null], [{ id: "1", type: "jump" }], [{ id: "1", type: "add", via: "menu", node: { id: "c", templateId: "t" } }], [{ ...click, node: { id: "a" } }], [{ ...click, port: { direction: "up", index: 0 } }], [{ id: "1", type: "connect", from: end("a") }], [{ id: "1", type: "connect", from: { ...end("a"), index: -1 }, to: end("b") }], [{ ...click, text: "x".repeat(501) }], Array(101).fill(click)])
    expect(() => input.toInstructions(bad)).toThrow();
});
