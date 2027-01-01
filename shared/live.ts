// What two people who look at the same script tell each other, shared by the API and the page.
import type { Match } from "./compare";
import type { NodePenDocument } from "./nodepen";

export const MAX_COMMENT = 2000;
/** More than this is the whole script. */
export const MAX_COMMENT_NODES = 50;

/** How often the page asks: with someone else there, and alone. */
export const TOGETHER_MS = 1000;
export const ALONE_MS = 10_000;
/** Someone who wasn't heard of for this long has left. Longer than `ALONE_MS`, with room for a slow request. */
export const GONE_SECONDS = 25;

export type Point = { x: number; y: number };
export type Person = { id: string; isLearner: boolean; nodeIds: string[]; cursor: Point | null };

export type ScriptComment = {
  id: string;
  parentId: string | null;
  text: string;
  nodeIds: string[];
  isMine: boolean;
  isLearner: boolean;
  createdAt: string;
  resolvedAt: string | null;
};
export type Thread = ScriptComment & { replies: ScriptComment[] };

/** What the page has, and what its user does. `revision` is null for the student, whose page has the newest script. */
export type LiveRequest = { revision: number | null; comments: string; nodeIds: string[]; cursor: Point | null };
/** Only what is new: without `script` or `comments`, the page is up to date. */
export type LiveAnswer = {
  people: Person[];
  /** The latest run with its state, so the page knows when to load the list. */
  lastRun: string;
  script?: { document: NodePenDocument; name: string; revision: number; match: Match | null };
  comments?: { version: string; list: ScriptComment[] };
};

/** Comments with their answers, in the order they were written. */
export function toThreads(list: ScriptComment[]): Thread[] {
  return list.filter((item) => !item.parentId).map((item) => ({ ...item, replies: list.filter((reply) => reply.parentId === item.id) }));
}
