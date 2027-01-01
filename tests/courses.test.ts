import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { chapters, courses, definitions, enrolments, lessons, steps, progress, runs, sandboxes, users, workspaces } from "../server/db/schema";
import * as tables from "../server/db/schema";
import { spendByWorkspace, spendElsewhere, usageOf } from "../server/compute/usage";
import { putFile, runPath } from "../server/compute/files";
import { defaultTemplates } from "../server/db/templates";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import { type CourseItem, moveItem, nextStep, nudgeItem, type Place } from "../shared/courses";
import type { NodePenDocument } from "../shared/nodepen";
import { ROLES, type Role, roleChoiceOf } from "../shared/roles";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { checkDailyRuns, courseTree, differencesOf, matchOf, resultsOf, moveWork, openStep, payerOf, runsToday, saveOrder, startWork, stepTemplates, taughtCourse, taughtStep, usageToday, usedIncluded } = await import("../server/utils/courses");
// What a route finds without an import.
for (const [name, value] of Object.entries({ openStep, differencesOf, resultsOf, tables, defineEventHandler: (handler: unknown) => handler })) vi.stubGlobal(name, value);
const { addActiveTime, courseInsights, courseUse } = await import("../server/utils/course-insights");

/** Each look at it is a new request, because one request asks OpenFGA only once. */
const eventOf = (id: string, ...roles: Role[]) => ({ get context() { return { user: { id, email: null, roles } }; } }) as unknown as H3Event;
const [teacher, other, student, stranger, admin] = [eventOf("teacher", "instructor"), eventOf("other", "instructor", "student"), eventOf("student", "student"), eventOf("stranger", "student"), eventOf("admin", "admin")];
const as = <T>(event: H3Event, work: (db: Db) => Promise<T>) => access.asUser(event, work);
/** Drizzle's own message is the query. Postgres' is in its cause. */
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const blocked = /row-level security/;

const [used, added, hidden] = defaultTemplates.gh.map((template) => template.guid) as [string, string, string];
const document = { meta: { name: "Start" }, nodes: { a: { templateId: used } } } as unknown as NodePenDocument;
let start = "", course = "", draft = "", step = "", draftStep = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const { context: { user } } of [teacher, other, student, stranger, admin]) {
    const { id, roles } = user!;
    await db.insert(users).values({ id, email: `${id}@example.com`, roles });
    await db.insert(workspaces).values({ id: `ws-${id}`, name: id, ownerId: id });
  }
  start = (await db.insert(definitions).values({ name: "Start", document, workspaceId: "ws-teacher" }).returning())[0]!.id;
  const add = async (isPublished: boolean) => (await db.insert(courses).values({ title: "Course", instructorId: "teacher", isPublished }).returning())[0]!.id;
const addLesson = async (courseId: string) => (await db.insert(lessons).values({ courseId, title: "Lesson", position: 0 }).returning())[0]!.id;
  const addStep = async (courseId: string) => (await db.insert(steps).values({ lessonId: await addLesson(courseId), title: "Step", position: 0, definitionId: start }).returning())[0]!.id;
  [course, draft] = [await add(true), await add(false)];
  [step, draftStep] = [await addStep(course), await addStep(draft)];
  await as(student, (tx) => tx.insert(enrolments).values({ courseId: course, userId: "student" }));
});

// @lat: [[tests#Tests#Courses#Roles]]
it("keeps roles to the four combinations, out of reach of users", async () => {
  for (const [choice, { roles }] of Object.entries(ROLES)) {
    expect(roleChoiceOf(roles)).toBe(choice);
    expect(input.toRoles(choice)).toEqual(roles);
  }
  for (const bad of ["owner", "constructor", ["admin"], null]) expect(() => input.toRoles(bad)).toThrow();
  expect(await refusal(as(student, (db) => db.update(users).set({ roles: ["admin"] })))).toMatch(/permission denied/);

  vi.stubEnv("ALLOWED_EMAILS", "first@example.com,*");
  const first = { id: "first", email: "first@example.com" };
  expect((await access.ensureUser(first)).roles).toEqual(["admin"]);
  await expect(access.setRoles("first", ["student"])).rejects.toThrow("always an admin");
  const guest = { id: "guest", email: "guest@example.com" };
  // Anyone can teach in the global organisation, until an admin takes that away.
  const mayTeach = async () => access.isAllowedTo(eventOf("guest", ...(await access.ensureUser(guest)).roles), "can_teach", "app:main");
  expect((await access.ensureUser(guest)).roles).toEqual(["student", "instructor"]);
  expect(await mayTeach()).toBe(true);
  expect(await access.setRoles("guest", ["student"])).toBe(true);
  // At once, although the user is known already.
  expect((await access.ensureUser(guest)).roles).toEqual(["student"]);
  expect(await mayTeach()).toBe(false);
  expect(await access.setRoles("nobody", ["admin"])).toBe(false);
  vi.unstubAllEnvs();
});

// @lat: [[tests#Tests#Courses#Who can change a course]]
it("lets only the instructor and admins change a course", async () => {
  for (const event of [teacher, admin]) expect((await taughtCourse(event, draft)).id).toBe(draft);
  const db = await useDb();
  for (const event of [other, student, eventOf("teacher", "student")]) {
    const { id, roles } = event.context.user!;
    await db.update(users).set({ roles }).where(eq(users.id, id));
    await expect(taughtCourse(event, course)).rejects.toThrow("not found");
    await expect(taughtStep(event, step)).rejects.toThrow("not found");
    // The same without the filters of the app.
    expect(await as(event, (db) => db.update(courses).set({ title: "Mine" }).returning())).toEqual([]);
    expect(await as(event, (db) => db.delete(steps).returning())).toEqual([]);
  }
  await db.update(users).set({ roles: ["instructor"] }).where(eq(users.id, "teacher"));
  expect(await refusal(as(student, (db) => db.insert(courses).values({ title: "x", instructorId: "student" })))).toMatch(blocked);
  expect(await refusal(as(other, (db) => db.insert(courses).values({ title: "x", instructorId: "teacher" })))).toMatch(blocked);
  // Someone else's definition would bring their workspace, and their bill.
  const id = crypto.randomUUID();
  const [mine] = await access.asUser(other, (db) => db.insert(courses).values({ id, title: "Other", instructorId: "other" }).returning(), { courses_edit: id });
  const [ofMine] = await as(other, (db) => db.insert(lessons).values({ courseId: mine!.id, title: "x", position: 0 }).returning());
  expect(await refusal(as(other, (db) => db.insert(steps).values({ lessonId: ofMine!.id, title: "x", position: 0, definitionId: start })))).toMatch(blocked);
  expect(await refusal(as(other, (db) => db.update(steps).set({ lessonId: ofMine!.id }).returning().then((rows) => { if (rows.length) throw new Error("took a step"); })))).toBe("allowed");
});

// @lat: [[tests#Tests#Courses#Drafts and joining]]
it("opens steps to those who joined, and drafts to nobody else", async () => {
  expect(await openStep(student, step)).toMatchObject({ isEnrolled: true, isTaught: false });
  expect(await openStep(teacher, draftStep)).toMatchObject({ isEnrolled: false, isTaught: true });
  await expect(openStep(stranger, step)).rejects.toThrow("Join the course");
  await expect(openStep(student, draftStep)).rejects.toThrow("not found");
  expect((await as(stranger, (db) => db.select().from(courses))).map((row) => row.id)).toEqual([course]);
  expect((await as(stranger, (db) => db.select().from(steps))).map((row) => row.id)).toEqual([step]);
  expect(await refusal(as(stranger, (db) => db.insert(enrolments).values({ courseId: draft, userId: "stranger" })))).toMatch(blocked);
  expect(await refusal(as(stranger, (db) => db.insert(enrolments).values({ courseId: course, userId: "student" })))).toMatch(blocked);
  expect(await refusal(as(stranger, (db) => db.insert(progress).values({ stepId: step, userId: "stranger" })))).toMatch(blocked);
});

// @lat: [[tests#Tests#Courses#Work on a step]]
it("gives each student one copy, which only they change and the instructor sees", async () => {
  const [first, second] = await Promise.all([startWork(step, "student"), startWork(step, "student")]);
  expect(first).toBe(second);
  const names = (event: H3Event) => as(event, async (db) => (await db.select({ id: definitions.id }).from(definitions).where(access.editableBy(db, event.context.user!))).map((row) => row.id));
  const seen = (event: H3Event) => as(event, async (db) => (await db.select({ id: definitions.id }).from(definitions).where(access.visibleTo(db, event.context.user!))).map((row) => row.id).sort());
  expect(await names(student)).toEqual([first]);
  expect(await names(teacher)).toEqual([start]);
  expect(await seen(teacher)).toEqual([start, first].sort());
  // Neither the instructor's own definition nor their workspace.
  expect((await as(student, (db) => db.select().from(definitions))).map((row) => row.id)).toEqual([first]);
  expect((await as(student, (db) => db.select().from(workspaces))).map((row) => row.id)).toEqual(["ws-student"]);
  expect(await as(stranger, (db) => db.select().from(definitions))).toEqual([]);

  const run = { kind: "solve" as const, definitionId: first, workspaceId: "ws-teacher", userId: "student" };
  await as(student, (db) => db.insert(runs).values(run));
  expect(await refusal(as(student, (db) => db.insert(runs).values({ ...run, workspaceId: "ws-other" })))).toMatch(blocked);
  expect(await refusal(as(stranger, (db) => db.insert(runs).values({ ...run, userId: "stranger" })))).toMatch(blocked);
  const runsOf = (event: H3Event) => as(event, (db) => db.select({ id: runs.id }).from(runs).where(access.runsOf(db, event.context.user!)));
  expect([await runsOf(student), await runsOf(teacher), await runsOf(stranger)].map((list) => list.length)).toEqual([1, 1, 0]);
});

// @lat: [[tests#Tests#Courses#Who pays for a run]]
it("counts a run for who started it, and builds for the workspace's owner", async () => {
  const db = await useDb();
  const run = { kind: "solve" as const, definitionId: start, workspaceId: "ws-teacher" };
  // Nobody starts a run on someone else's spend, or hands over their own.
  for (const userId of ["student", null]) expect(await refusal(as(teacher, (tx) => tx.insert(runs).values({ ...run, userId })))).toMatch(blocked);
  expect(await refusal(as(student, (tx) => tx.update(runs).set({ userId: "teacher" })))).toMatch(/permission denied/);
  // An instructor can still cancel a student's run.
  expect(await as(teacher, (tx) => tx.update(runs).set({ status: "cancelled" }).where(eq(runs.userId, "student")).returning({ id: runs.id }))).toHaveLength(1);

  const box = (name: string, userId: string | null, vercelUsd: number) => ({ name, userId, vercelUsd, workspaceId: "ws-teacher", region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 1, durationMs: 1000, rhinoUsd: 0, createdAt: new Date() });
  await db.insert(sandboxes).values([box("build", null, 1), box("teacher", "teacher", 2), box("student", "student", 4)]);
  const spent = (event: H3Event, id: string) => as(event, async (tx) => [(await spendByWorkspace(["ws-teacher"], id, tx))["ws-teacher"]?.vercelUsd, (await spendElsewhere(id, [`ws-${id}`], tx)).vercelUsd]);
  expect(await spent(teacher, "teacher")).toEqual([3, 0]);
  expect(await spent(student, "student")).toEqual([4, 4]);
  expect((await as(teacher, (tx) => tx.select().from(sandboxes))).map((row) => row.name).sort()).toEqual(["build", "teacher"]);
  expect((await as(student, (tx) => tx.select().from(sandboxes))).map((row) => row.name)).toEqual(["student"]);
  // As the owner of the tables, whom policies don't apply to.
  vi.stubEnv("LOCAL_COMPUTE_URL", "");
  const usage = await usageOf("ws-teacher", "teacher", async function* () { yield* []; });
  expect(usage).toMatchObject({ sandboxRuns: 2, definitions: 1, spend: { vercelUsd: 3 } });
  vi.unstubAllEnvs();
});

// @lat: [[tests#Tests#Courses#Components of a step]]
it("offers the components in the instructor's script", async () => {
  const db = await useDb();
  const scriptOf = (...guids: string[]) => ({ ...document, nodes: Object.fromEntries(guids.map((templateId, i) => [i, { templateId }])) }) as unknown as NodePenDocument;
  const change = (script: NodePenDocument) => db.update(definitions).set({ document: script }).where(eq(definitions.id, start));
  const offered = async (work?: NodePenDocument) => (await stepTemplates(step, work)).map((template) => template.guid).sort();
  expect(await offered()).toEqual([used]);
  await change(scriptOf(used, added, added));
  expect(await offered()).toEqual([used, added].sort());
  await change(scriptOf(added));
  expect(await offered()).toEqual([added]);
  // The student started when the script still had this one.
  expect(await offered(scriptOf(used))).toEqual([used, added].sort());
  expect(await offered(scriptOf(used))).not.toContain(hidden);
  // The finished version adds its components, and stays out of sight.
  await change(document);
  const [solution] = await db.insert(definitions).values({ name: "Finished", document: scriptOf(used, added), workspaceId: "ws-teacher" }).returning();
  await as(teacher, (tx) => tx.update(steps).set({ solutionId: solution!.id }).where(eq(steps.id, step)));
  expect(await offered()).toEqual([used, added].sort());
  expect(await as(student, (tx) => tx.select().from(definitions).where(eq(definitions.id, solution!.id)))).toEqual([]);
  const [foreign] = await db.insert(definitions).values({ name: "Not theirs", document, workspaceId: "ws-other" }).returning();
  expect(await refusal(as(teacher, (tx) => tx.update(steps).set({ solutionId: foreign!.id }).where(eq(steps.id, step))))).toMatch(blocked);
  await as(teacher, (tx) => tx.update(steps).set({ solutionId: null }).where(eq(steps.id, step)));
  // So do the instructions, because a student couldn't follow them otherwise.
  const instructions = [{ id: "1", type: "add" as const, node: { id: "new", templateId: added } }];
  await as(teacher, (tx) => tx.update(steps).set({ instructions }).where(eq(steps.id, step)));
  expect(await offered()).toEqual([used, added].sort());
  await as(teacher, (tx) => tx.update(steps).set({ instructions: [] }).where(eq(steps.id, step)));
  for (const { id } of [solution!, foreign!]) await db.delete(definitions).where(eq(definitions.id, id));

  await change(scriptOf());
  expect(await offered()).toHaveLength(defaultTemplates.gh.length);
  expect(await offered(scriptOf(used))).toHaveLength(defaultTemplates.gh.length);
  await change(document);
});

/** "A(1(a b)) 2(c)": chapters in capitals, lessons as numbers, steps in small letters. */
const show = (tree: CourseItem[]): string => tree.map((item) => (item.kind === "step" ? item.title : `${item.title}(${show(item.items)})`)).join(" ");
const make = (kind: CourseItem["kind"], title: string, ...items: CourseItem[]): CourseItem => ({ id: title, title, kind, items });

// @lat: [[tests#Tests#Courses#Moving in the tree]]
it("moves items only to where they can be", () => {
  const tree = [make("chapter", "A", make("lesson", "1", make("step", "a"), make("step", "b")), make("lesson", "2", make("step", "c"))), make("lesson", "3"), make("chapter", "B")];
  expect(show(tree)).toBe("A(1(a b) 2(c)) 3() B()");
  const move = (id: string, place: Place) => show(moveItem(tree, id, place));
  const nudge = (id: string, by: -1 | 1) => show(nudgeItem(tree, id, by));
  expect(move("a", { at: "after", id: "c" })).toBe("A(1(b) 2(c a)) 3() B()");
  expect(move("a", { at: "before", id: "3" })).toBe("A(1(b) 2(c)) 3(a) B()");
  expect(move("3", { at: "inside", id: "B" })).toBe("A(1(a b) 2(c)) B(3())");
  expect(move("1", { at: "after", id: "c" })).toBe("A(2(c) 1(a b)) 3() B()");
  expect(move("1", { at: "end" })).toBe("A(2(c)) 3() B() 1(a b)");
  expect(move("B", { at: "before", id: "c" })).toBe("B() A(1(a b) 2(c)) 3()");
  // Not into itself, and a step needs a lesson.
  for (const same of [moveItem(tree, "A", { at: "inside", id: "1" }), moveItem(tree, "a", { at: "end" }), moveItem(tree, "a", { at: "inside", id: "B" }), moveItem(tree, "a", { at: "after", id: "a" }), moveItem(tree, "nope", { at: "end" })]) expect(same).toBe(tree);

  expect([nudge("a", 1), nudge("b", 1), nudge("c", -1), nudge("c", 1)]).toEqual(["A(1(b a) 2(c)) 3() B()", "A(1(a) 2(b c)) 3() B()", "A(1(a b c) 2()) 3() B()", "A(1(a b) 2()) 3(c) B()"]);
  expect([nudge("2", 1), nudge("3", -1), nudge("3", 1), nudge("1", -1)]).toEqual(["A(1(a b)) 2(c) 3() B()", "A(1(a b) 2(c) 3()) B()", "A(1(a b) 2(c)) B(3())", "1(a b) A(2(c)) 3() B()"]);
  expect([nudgeItem(tree, "a", -1), nudgeItem(tree, "A", -1)]).toEqual([tree, tree]);
});

// @lat: [[tests#Tests#Courses#Saving the order]]
it("saves the whole order of a course, or nothing", async () => {
  const db = await useDb();
  const [mine, theirs] = (await db.insert(courses).values([{ title: "Tree", instructorId: "teacher" }, { title: "Tree", instructorId: "other" }]).returning()).map((row) => row.id) as [string, string];
  const [chapter, foreign] = (await db.insert(chapters).values([{ courseId: mine, title: "A", position: 0 }, { courseId: theirs, title: "X", position: 0 }]).returning()).map((row) => row.id) as [string, string];
  const [one, two] = (await db.insert(lessons).values([{ courseId: mine, title: "1", position: 1 }, { courseId: mine, title: "2", position: 2 }]).returning()).map((row) => row.id) as [string, string];
  const [a, b] = (await db.insert(steps).values([{ lessonId: one, title: "a", position: 0 }, { lessonId: one, title: "b", position: 1 }]).returning()).map((row) => row.id) as [string, string];
  const now = async () => show(await as(teacher, (tx) => courseTree(tx, mine)));
  const save = (order: Parameters<typeof saveOrder>[2], event = teacher) => as(event, (tx) => saveOrder(tx, mine, order));
  const leaf = (id: string) => ({ id, items: [] });
  expect(await now()).toBe("A() 1(a b) 2()");
  await save([{ id: two, items: [leaf(b)] }, { id: chapter, items: [{ id: one, items: [leaf(a)] }] }]);
  expect(await now()).toBe("2(b) A(1(a))");

  for (const wrong of [[leaf(two)], [{ id: two, items: [leaf(b), leaf(b)] }, { id: chapter, items: [{ id: one, items: [leaf(a)] }] }], [leaf(foreign), leaf(chapter), { id: two, items: [leaf(a), leaf(b)] }, leaf(one)]]) await expect(save(wrong)).rejects.toThrow("changed somewhere else");
  await expect(save([leaf(a), leaf(b), leaf(one), leaf(two), leaf(chapter)])).rejects.toThrow("can't be there");
  await expect(save([leaf(two)], other)).rejects.toThrow();
  expect(await now()).toBe("2(b) A(1(a))");
  expect(await refusal(as(teacher, (tx) => tx.update(lessons).set({ chapterId: foreign }).where(eq(lessons.id, one))))).toMatch(blocked);
  expect(() => input.toOrder([{ id: two, items: [{ id: one, items: [{ id: a, items: [leaf(b)] }] }] }])).toThrow("must be a list");
  // Steps never go by accident.
  await db.delete(chapters).where(eq(chapters.id, chapter));
  expect(await now()).toContain("1(a)");
  await db.delete(courses).where(eq(courses.id, mine));
  await db.delete(courses).where(eq(courses.id, theirs));
});

// @lat: [[tests#Tests#Courses#Parts to go]]
it("gives students numbers, and the differences only to who teaches the step", async () => {
  const db = await useDb();
  const scriptOf = (...guids: string[]) => ({ ...document, nodes: Object.fromEntries(guids.map((templateId, i) => [i, { templateId }])) }) as unknown as NodePenDocument;
  for (const none of [await matchOf(step, document), await differencesOf(step, document)]) expect(none).toBeNull();
  const [solution] = await db.insert(definitions).values({ name: "Finished", document: scriptOf(used, added, added), workspaceId: "ws-teacher" }).returning();
  await db.update(steps).set({ solutionId: solution!.id }).where(eq(steps.id, step));
  const none = { placed: 0, total: 0 };
  // Exactly this, so that nothing else can get through to a student.
  expect(await matchOf(step, scriptOf(used, added))).toEqual({ placed: 2, total: 3, parts: { components: { placed: 2, total: 3 }, connections: none, values: none }, outputs: { placed: 3, total: 3 } });
  const name = defaultTemplates.gh.find((template) => template.guid === added)!.name;
  // The starting script has the only output of this one, so that says nothing about the work.
  await db.update(definitions).set({ document }).where(eq(definitions.id, solution!.id));
  expect((await matchOf(step, document))!.outputs).toEqual({ placed: 0, total: 0 });
  await db.update(definitions).set({ document: scriptOf(used, added, added) }).where(eq(definitions.id, solution!.id));
  expect((await differencesOf(step, scriptOf(used, added)))!.differences).toEqual([{ part: "components", kind: "missing", nodeId: null, name, port: null, has: [], wants: [] }]);

  const { default: route } = await import("../server/api/definitions/[id]/differences.get");
  const [work] = await db.select({ id: definitions.id }).from(definitions).where(eq(definitions.learnerId, "student"));
  const ask = (event: H3Event, id = work!.id) => { vi.stubGlobal("uuidParam", () => id); return route(event as never); };
  expect((await ask(teacher))!.differences.length).toBeGreaterThan(0);
  const { default: resultsRoute } = await import("../server/api/definitions/[id]/results.get");
  const results = (event: H3Event) => { vi.stubGlobal("uuidParam", () => work!.id); return resultsRoute(event as never); };
  expect(await results(student)).toBeNull();
  expect(await ask(teacher)).toMatchObject({ needs: "finished", results: null });
  const solve = async (definitionId: string, script: NodePenDocument, value: string) => {
    const [{ revision }] = await db.select({ revision: definitions.revision }).from(definitions).where(eq(definitions.id, definitionId)) as [{ revision: number }];
    const [run] = await db.insert(runs).values({ kind: "solve", status: "succeeded", hasOutput: true, definitionId, workspaceId: "ws-teacher", document: script, revision }).returning();
    await putFile(runPath(run!, "output.json"), JSON.stringify({ outputs: [{ name: "x", nodeInstanceId: "n", portInstanceId: "out" }], values: [{ ParamName: "x", InnerTree: { "{0}": [{ type: "System.Double", data: value }] } }] }));
    return run!.id;
  };
  const script = { ...document, nodes: { n: { templateId: used, outputs: { out: 0 } } } } as unknown as NodePenDocument;
  const made = [await solve(solution!.id, script, "5")];
  expect(await ask(teacher)).toMatchObject({ needs: "work" });
  made.push(await solve(work!.id, script, "5.0000000001"));
  expect(await results(student)).toEqual({ same: 1, unclear: 0, total: 1 });
  expect(await ask(teacher)).toMatchObject({ needs: null, results: ["same"] });
  for (const event of [stranger, other, admin]) await expect(results(event)).rejects.toThrow("not found");
  // A change makes the last run old.
  await db.update(definitions).set({ revision: 99 }).where(eq(definitions.id, work!.id));
  expect(await results(student)).toBeNull();
  for (const id of made) await db.delete(runs).where(eq(runs.id, id));
  // An admin of the app sees progress, but not work.
  for (const event of [student, stranger, other, admin]) await expect(ask(event)).rejects.toThrow("not found");
  await expect(ask(teacher, start)).rejects.toThrow("not found");
  await db.update(steps).set({ solutionId: null }).where(eq(steps.id, step));
  await expect(ask(teacher)).rejects.toThrow("not found");
  await db.delete(definitions).where(eq(definitions.id, solution!.id));
});

// @lat: [[tests#Tests#Courses#Another workspace]]
it("moves students' work along when the step gets another workspace", async () => {
  const db = await useDb();
  await db.insert(workspaces).values({ id: "ws-second", name: "Second", ownerId: "teacher" });
  await as(teacher, (tx) => moveWork(tx, eq(steps.definitionId, start), "ws-second"));
  const [work] = await as(student, (tx) => tx.select({ workspaceId: definitions.workspaceId }).from(definitions));
  expect(work!.workspaceId).toBe("ws-second");
});

// @lat: [[tests#Tests#Courses#Progress is the student's]]
it("shows progress to the student and the instructor, with the student's address", async () => {
  await as(student, (db) => db.insert(progress).values({ stepId: step, userId: "student", completedAt: new Date() }));
  const count = async (event: H3Event) => (await as(event, (db) => db.select().from(progress))).length;
  expect([await count(student), await count(teacher), await count(admin), await count(other), await count(stranger)]).toEqual([1, 1, 1, 0, 0]);
  expect(await as(teacher, (db) => db.update(progress).set({ completedAt: null }).returning())).toEqual([]);
  const emails = async (event: H3Event) => (await as(event, (db) => db.select({ id: users.id }).from(users))).map((row) => row.id).sort();
  expect(await emails(teacher)).toEqual(["student", "teacher"]);
  expect(await emails(other)).toEqual(["other"]);
  expect(nextStep([{ id: 1, state: "done" }, { id: 2, state: "started" }, { id: 3, state: "new" }])).toMatchObject({ id: 2 });
});

// @lat: [[tests#Tests#Courses#Active time]]
it("counts time on a step once, and until it is done", async () => {
  const db = await useDb();
  const at = (seconds: number) => new Date(Date.now() - seconds * 1000);
  const seconds = async (set: Partial<typeof progress.$inferInsert>, sent: number) => {
    await db.update(progress).set({ activeSeconds: 100, ...set });
    await as(student, (tx) => addActiveTime(tx, step, "student", sent));
    return (await db.select().from(progress))[0]!.activeSeconds;
  };
  expect(await seconds({ completedAt: null, startedAt: at(500), activeAt: null }, 30)).toBe(130);
  // Another tab reported ten seconds ago.
  expect(await seconds({ activeAt: at(10) }, 30)).toBe(110);
  expect(await seconds({ activeAt: at(500) }, 100_000)).toBe(160);
  expect(await seconds({ completedAt: new Date(), activeAt: at(500) }, 30)).toBe(100);
});

// @lat: [[tests#Tests#Courses#Runs per day]]
it("stops a student at the limit of the day, also with many runs at once", async () => {
  const db = await useDb();
  const [work] = await db.select().from(definitions).where(eq(definitions.learnerId, "student"));
  const run = { kind: "solve" as const, definitionId: work!.id, workspaceId: work!.workspaceId, userId: "student" };
  const old = (await db.select().from(runs)).length;
  const [yesterday, broken] = await db.insert(runs).values([{ ...run, createdAt: new Date(Date.now() - 86_400_000) }, { ...run, status: "failed" }]).returning();
  const used = () => as(student, (tx) => runsToday(tx, course, "student"));
  expect(await used()).toBe(old);
  const tries = await Promise.all(Array.from({ length: 5 }, () => as(student, async (tx) => {
    await checkDailyRuns(tx, course, "student", old + 2);
    return (await tx.insert(runs).values(run).returning({ id: runs.id }))[0]!.id;
  }).catch((error: Error) => error.message)));
  expect(tries.filter((result) => result.includes("in this course for today"))).toHaveLength(3);
  expect(await used()).toBe(old + 2);
  // The footer shows the same number, and only for courses with a limit for this user.
  const shown = (event: H3Event) => as(event, (tx) => usageToday(tx, event.context.user!));
  expect(await shown(student)).toEqual({ total: old + 2, courses: [{ id: course, title: "Course", limit: 50, used: old + 2, included: null, includedUsed: 0 }] });
  expect((await shown(teacher)).courses).toEqual([]);
  expect((await shown(stranger)).courses).toEqual([]);
  expect(await openStep(student, step)).toMatchObject({ dailyRuns: 50 });
  expect(await openStep(teacher, step)).toMatchObject({ dailyRuns: null });
  expect(await as(student, (tx) => tx.update(courses).set({ dailyRuns: 1000 }).returning())).toEqual([]);
  for (const bad of [0, 1.5, "50", 1001, null]) expect(() => input.toDailyRuns(bad)).toThrow("between 1 and 1000");
  for (const id of [yesterday!.id, broken!.id, ...tries.filter((result) => !result.includes(" "))]) await db.delete(runs).where(eq(runs.id, id));
});

// @lat: [[tests#Tests#Courses#Runs that come with a course]]
it("puts a student's included runs on the instructor's spend, and further ones on their own", async () => {
  const db = await useDb();
  vi.stubEnv("LOCAL_COMPUTE_URL", "");
  const [work] = await db.select().from(definitions).where(eq(definitions.learnerId, "student"));
  const run = { kind: "solve" as const, workflowRunId: "x", definitionId: work!.id, workspaceId: work!.workspaceId, userId: "student" };
  const mine = eq(enrolments.userId, "student");
  const quota = async () => (await db.select({ runs: enrolments.includedRuns }).from(enrolments).where(mine))[0]!.runs;
  // Without a quota, nobody else can be made to pay.
  expect(await refusal(as(student, (tx) => tx.insert(runs).values({ ...run, payerId: "teacher" })))).toMatch(blocked);

  await as(teacher, (tx) => tx.update(courses).set({ includedRuns: 2 }).where(eq(courses.id, course)));
  // Nobody gives themselves more than the course has.
  const join = (includedRuns: number | null) => refusal(as(stranger, (tx) => tx.insert(enrolments).values({ courseId: course, userId: "stranger", includedRuns })));
  expect(await join(3)).toMatch(blocked);
  expect(await join(2)).toBe("allowed");
  await db.delete(enrolments).where(eq(enrolments.userId, "stranger"));
  expect(await refusal(as(student, (tx) => tx.update(enrolments).set({ includedRuns: 100 })))).toMatch(/permission denied/);
  // Theirs to keep, whatever the instructor does later.
  await db.update(enrolments).set({ includedRuns: 2 }).where(mine);
  await as(teacher, (tx) => tx.update(courses).set({ includedRuns: 1 }).where(eq(courses.id, course)));
  expect(await quota()).toBe(2);

  const add = () => as(student, async (tx) => {
    const open = { courseId: course, courseInstructorId: "teacher", includedRuns: await quotaIn(tx) };
    await checkDailyRuns(tx, course, "student", 1000);
    return (await tx.insert(runs).values({ ...run, payerId: await payerOf(tx, open, "student") }).returning({ id: runs.id, payerId: runs.payerId }))[0]!;
  });
  const quotaIn = async (tx: Db) => (await tx.select({ runs: enrolments.includedRuns }).from(enrolments).where(mine))[0]!.runs;
  const made = await Promise.all([add(), add(), add()]);
  expect(made.map((row) => row.payerId).sort()).toEqual(["teacher", "teacher", null].sort());
  expect(await as(student, (tx) => usedIncluded(tx, course, "student"))).toBe(2);
  expect(await refusal(as(student, (tx) => tx.insert(runs).values({ ...run, payerId: "other" })))).toMatch(blocked);
  expect(await refusal(as(student, (tx) => tx.update(runs).set({ payerId: null })))).toMatch(/permission denied/);
  expect(await openStep(student, step)).toMatchObject({ includedRuns: 2, courseInstructorId: "teacher" });
  expect(await openStep(teacher, step)).toMatchObject({ includedRuns: null });
  for (const bad of [0, 1.5, "5", 10_001]) expect(() => input.toIncludedRuns(bad)).toThrow("between 1 and 10000");
  expect(input.toIncludedRuns(null)).toBeNull();

  // The sandbox has who pays. The instructor sees what each student used, whoever paid.
  const box = { workspaceId: "ws-teacher", region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 1, durationMs: 1000, rhinoUsd: 1, vercelUsd: 2, createdAt: new Date() };
  const spent = async (event: H3Event, id: string) => as(event, async (tx) => (await spendByWorkspace(["ws-teacher"], id, tx, id === "teacher"))["ws-teacher"]?.vercelUsd ?? 0);
  const before = [await spent(teacher, "teacher"), await spent(student, "student")];
  await db.insert(sandboxes).values(made.map(({ id, payerId }, i) => ({ ...box, name: `q${i}`, runId: id, userId: payerId ?? "student" })));
  expect([await spent(teacher, "teacher"), await spent(student, "student")]).toEqual([before[0]! + 4, before[1]! + 2]);
  expect((await courseUse(course)).students.get("student")).toMatchObject({ includedRuns: 2, includedUsd: 6, vercelUsd: 6, rhinoUsd: 3 });

  for (const { id } of made) await db.delete(runs).where(eq(runs.id, id));
  for (const i of [0, 1, 2]) await db.delete(sandboxes).where(eq(sandboxes.name, `q${i}`));
  await db.update(enrolments).set({ includedRuns: null }).where(mine);
  await db.update(courses).set({ includedRuns: null }).where(eq(courses.id, course));
  vi.unstubAllEnvs();
});

// @lat: [[tests#Tests#Courses#Insights]]
it("tells an instructor how the course does and what each student used in it", async () => {
  const db = await useDb();
  vi.stubEnv("LOCAL_COMPUTE_URL", "");
  const [work] = await db.select().from(definitions).where(eq(definitions.learnerId, "student"));
  const [ok, failed] = await db.insert(runs).values((["succeeded", "failed"] as const).map((status) => ({ kind: "solve" as const, status, workflowRunId: "x", definitionId: work!.id, workspaceId: work!.workspaceId, userId: "student" }))).returning();
  const box = { workspaceId: "ws-teacher", region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 1, durationMs: 1000, rhinoUsd: 1, vercelUsd: 2, createdAt: new Date() };
  // The second is the build that the run needed, and the last is the student's own work elsewhere.
  await db.insert(sandboxes).values([{ ...box, name: "i1", runId: ok!.id, userId: "student" }, { ...box, name: "i2", runId: ok!.id, userId: null }, { ...box, name: "i3", userId: "student", workspaceId: "ws-student" }]);
  const { students } = await courseUse(course);
  expect([...students.keys()]).toEqual(["student"]);
  expect(students.get("student")).toMatchObject({ failedRuns: 1, computeMs: 1000, vercelUsd: 2, rhinoUsd: 1 });

  await db.update(progress).set({ completedAt: new Date(), activeSeconds: 90 });
  expect(await courseInsights(course)).toMatchObject({ students: 1, finished: 1, active: 1, averageLessonSeconds: 90, failedRuns: 1, source: "vercel", computeMs: 1000, spend: { vercelUsd: 2, rhinoUsd: 1 }, lessons: [{ started: 1, done: 1, averageSeconds: 90, stopped: 0, steps: [{ done: 1, failedRuns: 1 }] }] });
  const long = new Date(Date.now() - 8 * 86_400_000);
  await db.update(progress).set({ completedAt: null, startedAt: long, activeAt: long });
  await db.update(enrolments).set({ createdAt: long });
  await db.update(definitions).set({ updatedAt: long });
  expect(await courseInsights(course)).toMatchObject({ finished: 0, active: 0, averageLessonSeconds: null, lessons: [{ done: 0, stopped: 1, averageSeconds: null }] });
  for (const { id } of [ok!, failed!]) await db.delete(runs).where(eq(runs.id, id));
  for (const name of ["i1", "i2", "i3"]) await db.delete(sandboxes).where(eq(sandboxes.name, name));
  vi.unstubAllEnvs();
});

// @lat: [[tests#Tests#Courses#Deleting a course]]
it("deletes steps, work and progress with their course, and keeps the starting definition", async () => {
  await as(teacher, (db) => db.delete(courses).where(eq(courses.id, course)));
  const db = await useDb();
  expect((await db.select().from(definitions)).map((row) => row.id)).toEqual([start]);
  // What the student's runs cost is still the student's.
  expect((await as(student, (tx) => spendElsewhere("student", ["ws-student"], tx))).vercelUsd).toBe(4);
  expect([await db.select().from(progress), await db.select().from(runs), await db.select().from(enrolments)]).toEqual([[], [], []]);
});
