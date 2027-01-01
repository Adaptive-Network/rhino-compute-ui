// A student's work that an instructor looks at too: who is there, what changed, and what they say about it.
import { and, asc, count, desc, eq, gt, isNotNull, ne, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { GONE_SECONDS, type LiveAnswer, type LiveRequest, type ScriptComment } from "#shared/live";
import type { Db } from "../db/index";
import { comments, definitions, presence, runs } from "../db/schema";
import { runsOf, visibleTo } from "./access";

/** Someone's work that the user can see: their own, or that of a student in a course that they teach. */
async function visibleWork(event: H3Event, db: Db, id: string) {
  const [work] = await db.select({ learnerId: definitions.learnerId, revision: definitions.revision }).from(definitions)
    .where(and(eq(definitions.id, id), isNotNull(definitions.learnerId), visibleTo(db, requireUser(event))));
  if (!work) throw notFound("Work");
  return work;
}

export const isPresent = gt(presence.seenAt, sql`now() - make_interval(secs => ${GONE_SECONDS})`);

async function commentsOf(db: Db, id: string, me: string, learnerId: string | null): Promise<ScriptComment[]> {
  const rows = await db.select().from(comments).where(eq(comments.definitionId, id)).orderBy(asc(comments.createdAt), asc(comments.id));
  // Who wrote it is only told as one of the two sides, because students don't see the addresses of instructors.
  return rows.map(({ authorId, definitionId: _, updatedAt: __, createdAt, resolvedAt, ...row }) => ({
    ...row, isMine: authorId === me, isLearner: authorId === learnerId, createdAt: createdAt.toISOString(), resolvedAt: resolvedAt?.toISOString() ?? null,
  }));
}

/** Notes what the user does and gives what is new since their last request. */
// @lat: [[live#Live sessions#Keeping up]]
export async function meet(event: H3Event, id: string, { revision, comments: version, nodeIds, cursor }: LiveRequest): Promise<LiveAnswer> {
  const user = requireUser(event);
  const { stepId, document, ...answer } = await asUser(event, async (db) => {
    const work = await visibleWork(event, db, id);
    const now = { nodeIds, cursor, seenAt: sql`now()` };
    await db.insert(presence).values({ definitionId: id, userId: user.id, ...now }).onConflictDoUpdate({ target: [presence.definitionId, presence.userId], set: now });
    const others = await db.select().from(presence).where(and(eq(presence.definitionId, id), ne(presence.userId, user.id), isPresent)).orderBy(asc(presence.userId));
    const [run] = await db.select({ id: runs.id, status: runs.status }).from(runs).where(and(eq(runs.definitionId, id), runsOf(db, user))).orderBy(desc(runs.createdAt)).limit(1);
    // A removed comment changes the number, and everything else the time.
    const [state] = await db.select({ version: sql<string>`${count()} || ':' || coalesce(extract(epoch from max(${comments.updatedAt}))::text, '')` }).from(comments).where(eq(comments.definitionId, id));
    const [script] = revision === null || work.revision === revision ? [] : await db.select({ document: definitions.document, name: definitions.name, revision: definitions.revision, stepId: definitions.stepId }).from(definitions).where(eq(definitions.id, id));
    return {
      people: others.map((other) => ({ id: other.sessionId, isLearner: other.userId === work.learnerId, nodeIds: other.nodeIds, cursor: other.cursor })),
      lastRun: run ? `${run.id}:${run.status}` : "",
      ...(state!.version !== version && { comments: { version: state!.version, list: await commentsOf(db, id, user.id, work.learnerId) } }),
      stepId: script?.stepId, document: script?.document, name: script?.name, revision: script?.revision,
    };
  });
  const { name, revision: latest, ...rest } = answer;
  return { ...rest, ...(document && { script: { document, name: name!, revision: latest!, components: await componentsToGo(stepId!, document) } }) };
}

/** The others see at once that the user left, instead of after a while. */
export const leave = (event: H3Event, id: string) =>
  asUser(event, (db) => db.delete(presence).where(and(eq(presence.definitionId, id), eq(presence.userId, requireUser(event).id))));

// @lat: [[live#Live sessions#Comments]]
export const addComment = (event: H3Event, id: string, { text, nodeIds, parentId }: { text: string; nodeIds: string[]; parentId: string | null }) => asUser(event, async (db) => {
  await visibleWork(event, db, id);
  if (parentId) {
    const [parent] = await db.select({ parentId: comments.parentId }).from(comments).where(and(eq(comments.id, parentId), eq(comments.definitionId, id)));
    if (!parent || parent.parentId) throw notFound("Comment");
    // Whoever answers still has something to say about it.
    await db.update(comments).set({ resolvedAt: null, updatedAt: sql`clock_timestamp()` }).where(eq(comments.id, parentId));
  }
  const [added] = await db.insert(comments).values({ definitionId: id, parentId, text, nodeIds: parentId ? [] : nodeIds, authorId: requireUser(event).id, updatedAt: sql`clock_timestamp()` }).returning({ id: comments.id });
  return added!;
});

export const resolveComment = (event: H3Event, id: string, isResolved: boolean) => asUser(event, async (db) => {
  const [changed] = await db.update(comments).set({ resolvedAt: isResolved ? new Date() : null, updatedAt: sql`clock_timestamp()` })
    .where(and(eq(comments.id, id), sql`${comments.parentId} is null`)).returning({ id: comments.id });
  if (!changed) throw notFound("Comment");
});

/** Only one's own, and not with the answers of others. */
export const removeComment = (event: H3Event, id: string) => asUser(event, async (db) => {
  const [answer] = await db.select({ id: comments.id }).from(comments).where(eq(comments.parentId, id)).limit(1);
  if (answer) throw createError({ statusCode: 409, statusMessage: "Someone answered this comment. Resolve it instead" });
  const [removed] = await db.delete(comments).where(and(eq(comments.id, id), eq(comments.authorId, requireUser(event).id))).returning({ id: comments.id });
  if (!removed) throw notFound("Comment");
});
