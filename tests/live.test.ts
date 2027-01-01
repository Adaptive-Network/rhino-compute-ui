import { eq, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, expect, it, vi } from "vitest";
import { useDb } from "../server/db/index";
import { cohortInstructors, cohorts, comments, courses, definitions, enrolments, lessons, members, organisations, presence, steps, streams, users, workspaces } from "../server/db/schema";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import { type LiveRequest, toThreads } from "../shared/live";
import type { NodePenDocument } from "../shared/nodepen";
import type { Role } from "../shared/roles";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { matchOf } = await import("../server/utils/courses");
vi.stubGlobal("matchOf", matchOf);
const { addComment, leave, meet, removeComment, resolveComment } = await import("../server/utils/live");

/** A new request each time, because one request asks OpenFGA only once. */
const by = (id: string, role: Role) => () => ({ context: { user: { id, email: null, roles: [role] } } }) as unknown as H3Event;
const [teacher, colleague, student, classmate] = [by("teacher", "instructor"), by("colleague", "instructor"), by("student", "student"), by("classmate", "student")];
const nothing: LiveRequest = { revision: null, comments: "", nodeIds: [], cursor: null };
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const document = { meta: {}, nodes: { a: {} } } as unknown as NodePenDocument;
let work = "", start = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const event of [teacher, colleague, student, classmate]) {
    const { id, roles } = event().context.user!;
    await db.insert(users).values({ id, email: `${id}@example.com`, roles });
  }
  await db.insert(workspaces).values({ id: "ws", name: "ws", ownerId: "teacher" });
  const add = async (values: Partial<typeof definitions.$inferInsert>) => (await db.insert(definitions).values({ name: "Script", document, workspaceId: "ws", ...values }).returning())[0]!.id;
  start = await add({});
  const [course] = await db.insert(courses).values({ title: "Course", instructorId: "teacher", isPublished: true }).returning();
  const [lesson] = await db.insert(lessons).values({ courseId: course!.id, title: "Lesson", position: 0 }).returning();
  const [step] = await db.insert(steps).values({ lessonId: lesson!.id, title: "Step", position: 0, definitionId: start }).returning();
  for (const userId of ["student", "classmate"]) await db.insert(enrolments).values({ courseId: course!.id, userId });
  work = await add({ stepId: step!.id, learnerId: "student" });
});

// @lat: [[tests#Tests#Live sessions#Who can take part]]
it("is for the student and who teaches the course", async () => {
  for (const other of [classmate, colleague]) {
    expect(await refusal(meet(other(), work, nothing))).toBe("Work not found");
    expect(await refusal(addComment(other(), work, { text: "x", nodeIds: [], parentId: null }))).toBe("Work not found");
  }
  // Nor is it for a definition that isn't anyone's work.
  expect(await refusal(meet(teacher(), start, nothing))).toBe("Work not found");
  // The policies hold without the app's own check too.
  await addComment(teacher(), work, { text: "Hello", nodeIds: [], parentId: null });
  await meet(teacher(), work, nothing);
  for (const other of [classmate, colleague]) {
    expect(await access.asUser(other(), async (db) => [await db.select().from(comments), await db.select().from(presence)])).toEqual([[], []]);
    expect(await refusal(access.asUser(other(), (db) => db.insert(comments).values({ definitionId: work, authorId: other().context.user!.id, text: "x" })))).toMatch(/row-level security/);
    expect(await refusal(access.asUser(other(), (db) => db.insert(presence).values({ definitionId: work, userId: other().context.user!.id })))).toMatch(/row-level security/);
  }
  expect(await refusal(access.asUser(teacher(), (db) => db.insert(comments).values({ definitionId: work, authorId: "student", text: "x" })))).toMatch(/row-level security/);
  await (await useDb()).delete(comments);
  await leave(teacher(), work);
});

// @lat: [[tests#Tests#Live sessions#Instructors of a cohort]]
it("is for an instructor of the student's cohort, and not for those of another", async () => {
  const db = await useDb();
  const [course] = await db.select({ id: courses.id }).from(courses);
  const add = async (name: string) => (await db.insert(cohorts).values({ courseId: course!.id, name }).returning())[0]!.id;
  const [theirs, another] = [await add("A"), await add("B")];
  await db.update(enrolments).set({ cohortId: theirs }).where(eq(enrolments.userId, "student"));
  await db.insert(cohortInstructors).values({ cohortId: another, userId: "colleague" });
  expect(await refusal(meet(colleague(), work, nothing))).toBe("Work not found");
  await db.insert(cohortInstructors).values({ cohortId: theirs, userId: "colleague" });
  expect((await meet(colleague(), work, { ...nothing, revision: 0 })).script).toMatchObject({ revision: 1 });
  const { id } = await addComment(colleague(), work, { text: "Hi", nodeIds: [], parentId: null });
  await removeComment(colleague(), id);
  await leave(colleague(), work);
  await db.delete(cohortInstructors);
});

// @lat: [[tests#Tests#Live sessions#Tutors of a stream]]
it("is for the tutor of the student's stream, and not for that of another in the same cohort", async () => {
  const db = await useDb();
  const [course] = await db.select({ id: courses.id }).from(courses);
  const [school] = await db.insert(organisations).values({ name: "University", type: "education" }).returning();
  await db.insert(members).values({ organisationId: school!.id, userId: "colleague", roles: ["student"] });
  await db.update(courses).set({ organisationId: school!.id });
  const [cohort] = await db.insert(cohorts).values({ courseId: course!.id, name: "C" }).returning();
  const add = async (name: string, tutorId: string) => (await db.insert(streams).values({ cohortId: cohort!.id, name, tutorId }).returning())[0]!.id;
  const [theirs, another] = [await add("A", "teacher"), await add("B", "colleague")];
  await db.update(enrolments).set({ cohortId: cohort!.id, streamId: theirs }).where(eq(enrolments.userId, "student"));
  expect(await refusal(meet(colleague(), work, nothing))).toBe("Work not found");
  expect(await refusal(addComment(colleague(), work, { text: "x", nodeIds: [], parentId: null }))).toBe("Work not found");
  await db.update(enrolments).set({ streamId: another }).where(eq(enrolments.userId, "student"));
  expect((await meet(colleague(), work, { ...nothing, revision: 0 })).script).toMatchObject({ revision: 1 });
  const { id } = await addComment(colleague(), work, { text: "Hi", nodeIds: [], parentId: null });
  await removeComment(colleague(), id);
  await leave(colleague(), work);
  await db.update(courses).set({ organisationId: null });
  await db.delete(cohorts);
  await db.delete(organisations);
});

// @lat: [[tests#Tests#Live sessions#Seeing each other]]
it("shows who is there and what they point at, until they leave", async () => {
  expect((await meet(student(), work, nothing)).people).toEqual([]);
  const seen = await meet(teacher(), work, { ...nothing, nodeIds: ["a"], cursor: { x: 1, y: 2 } });
  expect(seen.people).toMatchObject([{ isLearner: true, nodeIds: [] }]);
  const { people } = await meet(student(), work, nothing);
  expect(people).toEqual([{ id: expect.any(String), isLearner: false, nodeIds: ["a"], cursor: { x: 1, y: 2 } }]);
  // Students don't learn who it is, not even by id.
  expect(JSON.stringify(people)).not.toContain("teacher");
  await leave(teacher(), work);
  expect((await meet(student(), work, nothing)).people).toEqual([]);
  // Someone whose browser closed without a word.
  await meet(teacher(), work, nothing);
  await (await useDb()).update(presence).set({ seenAt: sql`now() - interval '1 minute'` }).where(eq(presence.userId, "teacher"));
  expect((await meet(student(), work, nothing)).people).toEqual([]);
});

// @lat: [[tests#Tests#Live sessions#Only what is new]]
it("sends the script and the comments only when they changed", async () => {
  const first = await meet(teacher(), work, { ...nothing, revision: 0 });
  expect(first.script).toMatchObject({ revision: 1, document });
  const upToDate = { ...nothing, revision: 1, comments: first.comments?.version ?? "0:" };
  expect(await meet(teacher(), work, upToDate)).toEqual({ people: [expect.anything()], lastRun: "" });
  await access.asUser(student(), (db) => db.update(definitions).set({ name: "Changed", revision: 2 }).where(eq(definitions.id, work)));
  expect((await meet(teacher(), work, upToDate)).script).toMatchObject({ name: "Changed", revision: 2 });
  // The student's own page has the newest script.
  expect((await meet(student(), work, nothing)).script).toBeUndefined();

  const { id } = await addComment(teacher(), work, { text: "Look", nodeIds: ["a"], parentId: null });
  let { comments: news } = await meet(student(), work, upToDate);
  expect(news!.list).toMatchObject([{ id, text: "Look", nodeIds: ["a"], isMine: false, isLearner: false }]);
  const again = () => meet(student(), work, { ...nothing, comments: news!.version });
  expect((await again()).comments).toBeUndefined();
  await resolveComment(teacher(), id, true);
  news = (await again()).comments;
  expect(news!.list[0]!.resolvedAt).not.toBeNull();
  await removeComment(teacher(), id);
  expect((await again()).comments!.list).toEqual([]);
});

// @lat: [[tests#Tests#Live sessions#Answers]]
it("opens a comment again with an answer, and keeps what others said", async () => {
  const { id } = await addComment(teacher(), work, { text: "Why?", nodeIds: ["a"], parentId: null });
  await resolveComment(student(), id, true);
  const answer = await addComment(student(), work, { text: "Because", nodeIds: ["a"], parentId: id });
  const list = (await meet(student(), work, nothing)).comments!.list;
  expect(toThreads(list)).toMatchObject([{ id, resolvedAt: null, replies: [{ text: "Because", nodeIds: [], isMine: true }] }]);
  expect(await refusal(addComment(student(), work, { text: "x", nodeIds: [], parentId: answer.id }))).toBe("Comment not found");
  expect(await refusal(resolveComment(student(), answer.id, true))).toBe("Comment not found");
  expect(await refusal(removeComment(teacher(), id))).toMatch("Someone answered");
  expect(await refusal(removeComment(teacher(), answer.id))).toBe("Comment not found");
  expect(await refusal(access.asUser(teacher(), (db) => db.update(comments).set({ text: "Changed" }).where(eq(comments.id, answer.id))))).toMatch(/permission denied/);
  await removeComment(student(), answer.id);
  await removeComment(teacher(), id);
  await (await useDb()).delete(definitions).where(eq(definitions.id, work));
  expect(await (await useDb()).select().from(presence)).toEqual([]);
});
