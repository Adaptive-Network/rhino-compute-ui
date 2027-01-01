import { expect, it } from "vitest";
import { compareScripts } from "../shared/compare";
import type { NodePenDocument } from "../shared/nodepen";
import { defaultTemplates } from "../server/db/templates";

const templates = defaultTemplates.gh;
const guidOf = (name: string) => templates.find((template) => template.name === name)!.guid;
type Spec = { type: string; in?: (string | number | null | string[])[]; flags?: string[]; config?: object; off?: boolean };
type Script = Pick<NodePenDocument, "nodes">;
const tree = (...values: (string | number)[]) => ({ branches: values.length ? [{ order: 0, path: "{0}", values: values.map((value, order) => ({ type: "number", order, description: String(value), value: String(value) })) }] : [] });

/** Inputs are "@name" for a wire, several of those in a list, or a value. `prefix` gives every node and port another id. */
function scriptOf(specs: Record<string, Spec>, prefix = "", names = Object.keys(specs)): Script {
  const nodes = Object.fromEntries(names.map((name) => {
    const { type, in: inputs = [], flags = [], config, off } = specs[name]!;
    const ports = inputs.map((_, i) => `${prefix}${name}-in${i}`);
    const of = <T>(each: (input: (typeof inputs)[number], i: number) => T) => Object.fromEntries(ports.map((port, i) => [port, each(inputs[i]!, i)]));
    const wires = (input: unknown) => [input].flat().filter((text): text is string => typeof text === "string" && text.startsWith("@")).map((text) => ({ nodeInstanceId: prefix + text.slice(1), portInstanceId: `${prefix}${text.slice(1)}-out` }));
    return [prefix + name, {
      instanceId: prefix + name, templateId: guidOf(type), position: { x: Math.random(), y: Math.random() }, status: { isEnabled: !off }, nodeConfiguration: config,
      inputs: of((_, i) => i), outputs: { [`${prefix}${name}-out`]: 0 }, sources: of(wires), values: of((input) => (input === null || wires(input).length ? tree() : tree(input as string | number))),
      portConfigurations: { ...of((_, i) => ({ label: null, flags: i ? [] : flags })), [`${prefix}${name}-out`]: { label: null, flags: [] } },
    }];
  }));
  return { nodes };
}
const compare = (mine: Script, goal: Script) => compareScripts(mine, goal, templates)!;
const counts = (mine: Script, goal: Script) => Object.values(compare(mine, goal).match.parts).map((part) => `${part.placed}/${part.total}`).join(" ");
const words = (mine: Script, goal: Script) => compare(mine, goal).differences.map((item) => `${item.kind} ${item.name}${item.port ? `, ${item.port}` : ""}${item.kind === "changed" ? `: ${item.has.join("+")} / ${item.wants.join("+")}` : ""}`);

const goal: Record<string, Spec> = {
  a: { type: "Number Slider", in: [1] }, b: { type: "Number Slider", in: [2] }, r: { type: "Number Slider", in: [8] },
  add: { type: "Addition", in: ["@a", "@b"] }, far: { type: "Distance", in: ["@add", "@r"] }, sum: { type: "Mass Addition", in: ["@far"] },
};

// @lat: [[tests#Tests#Comparing scripts#Ids, order and places]]
it("finds the same script again, whatever its ids, order and positions", () => {
  expect(counts(scriptOf(goal, "x-", Object.keys(goal).reverse()), scriptOf(goal))).toBe("6/6 5/5 3/3");
  expect(words(scriptOf(goal, "x-"), scriptOf(goal))).toEqual([]);

  // Random scripts of few types, so that many nodes look alike.
  let seed = 7;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  for (let round = 0; round < 150; round++) {
    const size = 2 + random(40);
    const specs: Record<string, Spec> = {};
    const input = (i: number) => (i && random(4) ? `@n${random(i)}` : random(3) ? random(3) : null);
    for (let i = 0; i < size; i++) specs[`n${i}`] = random(3) ? { type: ["Merge", "Addition"][random(2)]!, in: [input(i), input(i)] } : { type: "Number Slider", in: [random(3)] };
    const shuffled = Object.keys(specs).map((name) => [random(1e6), name] as const).sort((x, y) => x[0] - y[0]).map(([, name]) => name);
    expect(words(scriptOf(specs, "x-", shuffled), scriptOf(specs)), `round ${round}`).toEqual([]);
  }
});

// @lat: [[tests#Tests#Comparing scripts#Same meaning]]
it("sees through relays, swapped inputs, notes and other ways to write a number", () => {
  const same: Record<string, Spec> = {
    ...goal, a: { type: "Number Slider", in: ["1.0"] },
    add: { type: "Addition", in: ["@b", "@pass"] }, pass: { type: "Relay", in: ["@on"] }, on: { type: "Relay", in: ["@a"] },
  };
  // The ports of a relay have fixed names.
  const script = scriptOf(same, "x-");
  for (const name of ["x-pass", "x-on"]) script.nodes[name].sources = { input: Object.values(script.nodes[name].sources)[0] };
  expect(words(script, scriptOf(goal))).toEqual([]);
  // Order matters to other components.
  const merge = (...order: string[]) => scriptOf({ a: goal.a!, b: goal.b!, m: { type: "Merge", in: order } });
  expect(counts(merge("@b", "@a"), merge("@a", "@b"))).toBe("3/3 0/2 2/2");
  const note = (text: string) => scriptOf({ ...goal, note: { type: "Panel", in: [""], config: { textContent: text } } });
  expect(words(note("My notes"), note("Theirs"))).toEqual([]);
});

// @lat: [[tests#Tests#Comparing scripts#Differences]]
it("names what is missing, extra, wired or set differently", () => {
  expect(words(scriptOf({ ...goal, r: { type: "Number Slider", in: [5] } }, "x-"), scriptOf(goal))).toEqual(["changed Number Slider: 5 / 8"]);
  const unwired = scriptOf({ ...goal, sum: { type: "Mass Addition", in: [null] } }, "x-");
  expect(words(unwired, scriptOf(goal))).toEqual(["changed Mass Addition:  / Distance"]);
  expect(counts(unwired, scriptOf(goal))).toBe("6/6 4/5 3/3");
  const { sum: _, ...without } = goal;
  expect(words(scriptOf(without, "x-"), scriptOf(goal))).toEqual(["missing Mass Addition"]);
  expect(counts(scriptOf(without, "x-"), scriptOf(goal))).toBe("5/6 4/5 3/3");
  // Something extra is told, but costs nothing.
  const extra = scriptOf({ ...goal, more: { type: "Merge", in: ["@a", null] } }, "x-");
  expect(words(extra, scriptOf(goal))).toEqual(["extra Merge"]);
  expect(counts(extra, scriptOf(goal))).toBe("6/6 5/5 3/3");

  const set = (flags: string[], value: boolean, off = false) => scriptOf({ t: { type: "Boolean Toggle", config: { value } }, sum: { type: "Mass Addition", in: ["@t"], flags, off } });
  expect(words(set([], false, true), set(["graft"], true)).sort()).toEqual(["changed Boolean Toggle: False / True", "changed Mass Addition, Input:  / graft", "changed Mass Addition: Disabled / "]);
  expect(counts(set([], false), set(["graft"], true))).toBe("2/2 1/1 0/2");
});

// @lat: [[tests#Tests#Comparing scripts#Counting components]]
it("counts each type up to as often as the finished version has it", () => {
  const some = (...types: string[]) => scriptOf(Object.fromEntries(types.map((type, i) => [i, { type }])));
  expect(counts(some("Merge", "Merge", "Merge", "Distance"), some("Addition", "Merge", "Merge"))).toBe("2/3 0/0 0/0");
  expect(compareScripts(some(), some("Merge"))!.match).toMatchObject({ placed: 0, total: 1 });
  for (const none of [undefined, some()]) expect(compareScripts(some("Merge"), none)).toBeNull();
  // Nodes that tests and older scripts have only half.
  expect(compareScripts({ nodes: { a: { templateId: "x" } } }, { nodes: { b: { templateId: "x" } } })!.match.placed).toBe(1);
});

// @lat: [[tests#Tests#Comparing scripts#Large scripts]]
it("compares large scripts in time", () => {
  const large = (count: number) => scriptOf(Object.fromEntries(Array.from({ length: count }, (_, i): [string, Spec] => [`n${i}`, i % 3 ? { type: "Addition", in: [`@n${i - 1}`, i] } : { type: "Number Slider", in: [i] }])), "x-");
  const time = (count: number) => { const [mine, goal] = [large(count), large(count)]; const start = performance.now(); expect(compare(mine, goal).differences).toEqual([]); return performance.now() - start; };
  expect(time(150)).toBeLessThan(2000);
  expect(time(900)).toBeLessThan(2000);
});
