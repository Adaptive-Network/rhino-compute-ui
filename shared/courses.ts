import type { NodePenDocument } from "./nodepen";

export type StepState = "new" | "started" | "done";

export const stepState = (progress: { completedAt: unknown } | null | undefined): StepState => (!progress ? "new" : progress.completedAt ? "done" : "started");

/** Where a student goes on: the first step that isn't done, or the first one when all are. */
export const nextStep = <T extends { state: StepState }>(steps: T[]) => steps.find((step) => step.state !== "done") ?? steps[0];

/** The guids of the components in these scripts. A step offers students those of the instructor's. */
export const usedComponents = (...documents: (Pick<NodePenDocument, "nodes"> | undefined)[]) =>
  new Set(documents.flatMap((document) => Object.values(document?.nodes ?? {}).map((node) => node.templateId as string)));

// ---- The tree of a course ----------------------------------------------------------------------------------

export type Kind = "chapter" | "lesson" | "step";
export type CourseItem = { id: string; kind: Kind; title: string; items: CourseItem[]; hasEditor?: boolean; state?: StepState };
/** What can be in what. A lesson can also stand between the chapters. */
// @lat: [[courses#Courses#Chapters, lessons and steps]]
export const HOLDS: Record<Kind | "course", Kind[]> = { course: ["chapter", "lesson"], chapter: ["lesson"], lesson: ["step"], step: [] };
export const DEFAULT_DAILY_RUNS = 50;
export const MAX_DAILY_RUNS = 1000;

/** Steps in the order that students take them, with where each one is. */
export const stepsIn = (tree: CourseItem[], lesson?: CourseItem, chapter?: CourseItem): { id: string; title: string; hasEditor: boolean; state: StepState; lessonId: string; lesson: string; chapter: string | null }[] =>
  tree.flatMap((item) => (item.kind === "step"
    ? [{ id: item.id, title: item.title, hasEditor: !!item.hasEditor, state: item.state ?? "new", lessonId: lesson!.id, lesson: lesson!.title, chapter: chapter?.title ?? null }]
    : stepsIn(item.items, item.kind === "lesson" ? item : undefined, item.kind === "chapter" ? item : chapter)));
export const lessonsIn = (tree: CourseItem[]): CourseItem[] => tree.flatMap((item) => (item.kind === "lesson" ? [item] : lessonsIn(item.items)));

/** From the top of the tree to an item. Empty when it isn't there. */
export function pathTo(tree: CourseItem[], id: string): CourseItem[] {
  for (const item of tree) {
    if (item.id === id) return [item];
    const path = pathTo(item.items, id);
    if (path.length) return [item, ...path];
  }
  return [];
}

const without = (tree: CourseItem[], id: string): CourseItem[] => tree.filter((item) => item.id !== id).map((item) => ({ ...item, items: without(item.items, id) }));
const insert = (tree: CourseItem[], parent: string | undefined, index: number, added: CourseItem): CourseItem[] =>
  parent === undefined ? tree.toSpliced(index, 0, added) : tree.map((item) => (item.id === parent ? { ...item, items: item.items.toSpliced(index, 0, added) } : { ...item, items: insert(item.items, parent, index, added) }));

/** Where something is dropped: beside an item, as the first thing in it, or at the end of the course. */
export type Place = { at: "before" | "after" | "inside"; id: string } | { at: "end" };

/**
 * Moves an item to the nearest place that can hold it: a chapter dropped on a step goes beside that step's chapter.
 * Without such a place, the same tree comes back.
 */
export function moveItem(tree: CourseItem[], id: string, place: Place): CourseItem[] {
  const moved = pathTo(tree, id).at(-1);
  if (!moved) return tree;
  const rest = without(tree, id);
  if (place.at === "end") return HOLDS.course.includes(moved.kind) ? [...rest, moved] : tree;
  // Empty when the target is the item itself or in it.
  const path = pathTo(rest, place.id);
  const target = path.at(-1);
  if (!target) return tree;
  if (place.at === "inside" && HOLDS[target.kind].includes(moved.kind)) return insert(rest, target.id, 0, moved);
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const parent = path[depth - 1];
    if (HOLDS[parent?.kind ?? "course"].includes(moved.kind)) return insert(rest, parent?.id, (parent?.items ?? rest).indexOf(path[depth]!) + (place.at === "before" ? 0 : 1), moved);
  }
  return HOLDS[target.kind].includes(moved.kind) ? insert(rest, target.id, 0, moved) : tree;
}

/** One place up or down, for the keyboard. It walks into and out of the chapters and lessons on its way. */
export function nudgeItem(tree: CourseItem[], id: string, by: -1 | 1): CourseItem[] {
  const path = pathTo(tree, id);
  const [item, parent] = [path.at(-1), path.at(-2)];
  if (!item) return tree;
  const side = by < 0 ? "before" : "after";
  /** To the near end of something that holds it. */
  const enter = (into: CourseItem) => {
    const last = by < 0 ? into.items.at(-1) : undefined;
    return moveItem(tree, id, last ? { at: "after", id: last.id } : { at: "inside", id: into.id });
  };
  const siblings = parent?.items ?? tree;
  const neighbour = siblings[siblings.indexOf(item) + by];
  if (neighbour) return HOLDS[neighbour.kind].includes(item.kind) ? enter(neighbour) : moveItem(tree, id, { at: side, id: neighbour.id });
  if (!parent) return tree;
  if (item.kind !== "step") return moveItem(tree, id, { at: side, id: parent.id });
  const lessons = lessonsIn(tree);
  const next = lessons[lessons.indexOf(parent) + by];
  return next ? enter(next) : tree;
}

// ---- Rings and insights ------------------------------------------------------------------------------------

/**
 * How many of the components in the finished version are in a student's work. Counts each type up to as often as the
 * finished version has it, so extras don't count. Null when there is nothing to compare with.
 */
// @lat: [[courses#Courses#Components to go]]
export function componentsPlaced(work: Pick<NodePenDocument, "nodes">, finished: Pick<NodePenDocument, "nodes"> | undefined) {
  const countOf = (document?: Pick<NodePenDocument, "nodes">) => {
    const counts = new Map<string, number>();
    for (const node of Object.values(document?.nodes ?? {})) counts.set(node.templateId, (counts.get(node.templateId) ?? 0) + 1);
    return counts;
  };
  const [mine, goal] = [countOf(work), countOf(finished)];
  const total = [...goal.values()].reduce((sum, count) => sum + count, 0);
  return total ? { total, placed: [...goal].reduce((sum, [type, count]) => sum + Math.min(count, mine.get(type) ?? 0), 0) } : null;
}

/** After this many days without work, a student who isn't finished counts as quiet. */
export const QUIET_DAYS = 7;
export const isQuiet = (lastActiveAt: Date | string, now = Date.now()) => now - new Date(lastActiveAt).getTime() >= QUIET_DAYS * 86_400_000;
