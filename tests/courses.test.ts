import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { courses, definitions, enrolments, lessons, progress, runs, sandboxes, users, workspaces } from "../server/db/schema";
import { spendByWorkspace, spendElsewhere, usageOf } from "../server/compute/usage";
import { defaultTemplates } from "../server/db/templates";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import { nextLesson } from "../shared/courses";
import type { NodePenDocument } from "../shared/nodepen";
import { ROLES, type Role, roleChoiceOf } from "../shared/roles";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { lessonTemplates, moveWork, openLesson, startWork, taughtCourse, taughtLesson } = await import("../server/utils/courses");

const eventOf = (id: string, ...roles: Role[]) => ({ context: { user: { id, email: null, roles } } }) as unknown as H3Event;
const [teacher, other, student, stranger, admin] = [eventOf("teacher", "instructor"), eventOf("other", "instructor", "student"), eventOf("student", "student"), eventOf("stranger", "student"), eventOf("admin", "admin")];
const as = <T>(event: H3Event, work: (db: Db) => Promise<T>) => access.asUser(event, work);
/** Drizzle's own message is the query. Postgres' is in its cause. */
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const blocked = /row-level security/;

const [used, added, hidden] = defaultTemplates.gh.map((template) => template.guid) as [string, string, string];
const document = { meta: { name: "Start" }, nodes: { a: { templateId: used } } } as unknown as NodePenDocument;
let start = "", course = "", draft = "", lesson = "", draftLesson = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const id of ["teacher", "other", "student", "stranger", "admin"]) {
    await db.insert(users).values({ id, email: `${id}@example.com` });
    await db.insert(workspaces).values({ id: `ws-${id}`, name: id, ownerId: id });
  }
  start = (await db.insert(definitions).values({ name: "Start", document, workspaceId: "ws-teacher" }).returning())[0]!.id;
  const add = async (isPublished: boolean) => (await db.insert(courses).values({ title: "Course", instructorId: "teacher", isPublished }).returning())[0]!.id;
  const addLesson = async (courseId: string) => (await db.insert(lessons).values({ courseId, title: "Lesson", position: 0, definitionId: start }).returning())[0]!.id;
  [course, draft] = [await add(true), await add(false)];
  [lesson, draftLesson] = [await addLesson(course), await addLesson(draft)];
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
  expect((await access.ensureUser(guest)).roles).toEqual(["student"]);
  expect(await access.setRoles("guest", ["student", "instructor"])).toBe(true);
  // At once, although the user is known already.
  expect((await access.ensureUser(guest)).roles).toEqual(["student", "instructor"]);
  expect(await access.setRoles("nobody", ["admin"])).toBe(false);
  vi.unstubAllEnvs();
});

// @lat: [[tests#Tests#Courses#Who can change a course]]
it("lets only the instructor and admins change a course", async () => {
  for (const event of [teacher, admin]) expect((await taughtCourse(event, draft)).id).toBe(draft);
  for (const event of [other, student, eventOf("teacher", "student")]) {
    await expect(taughtCourse(event, course)).rejects.toThrow("not found");
    await expect(taughtLesson(event, lesson)).rejects.toThrow("not found");
    // The same without the filters of the app.
    expect(await as(event, (db) => db.update(courses).set({ title: "Mine" }).returning())).toEqual([]);
    expect(await as(event, (db) => db.delete(lessons).returning())).toEqual([]);
  }
  expect(await refusal(as(student, (db) => db.insert(courses).values({ title: "x", instructorId: "student" })))).toMatch(blocked);
  expect(await refusal(as(other, (db) => db.insert(courses).values({ title: "x", instructorId: "teacher" })))).toMatch(blocked);
  // Someone else's definition would bring their workspace, and their bill.
  const [mine] = await as(other, (db) => db.insert(courses).values({ title: "Other", instructorId: "other" }).returning());
  expect(await refusal(as(other, (db) => db.insert(lessons).values({ courseId: mine!.id, title: "x", position: 0, definitionId: start })))).toMatch(blocked);
});

// @lat: [[tests#Tests#Courses#Drafts and joining]]
it("opens lessons to those who joined, and drafts to nobody else", async () => {
  expect(await openLesson(student, lesson)).toMatchObject({ isEnrolled: true, isTaught: false });
  expect(await openLesson(teacher, draftLesson)).toMatchObject({ isEnrolled: false, isTaught: true });
  await expect(openLesson(stranger, lesson)).rejects.toThrow("Join the course");
  await expect(openLesson(student, draftLesson)).rejects.toThrow("not found");
  expect((await as(stranger, (db) => db.select().from(courses))).map((row) => row.id)).toEqual([course]);
  expect((await as(stranger, (db) => db.select().from(lessons))).map((row) => row.id)).toEqual([lesson]);
  expect(await refusal(as(stranger, (db) => db.insert(enrolments).values({ courseId: draft, userId: "stranger" })))).toMatch(blocked);
  expect(await refusal(as(stranger, (db) => db.insert(enrolments).values({ courseId: course, userId: "student" })))).toMatch(blocked);
  expect(await refusal(as(stranger, (db) => db.insert(progress).values({ lessonId: lesson, userId: "stranger" })))).toMatch(blocked);
});

// @lat: [[tests#Tests#Courses#Work on a lesson]]
it("gives each student one copy, which only they change and the instructor sees", async () => {
  const [first, second] = await Promise.all([startWork(lesson, "student"), startWork(lesson, "student")]);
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

// @lat: [[tests#Tests#Courses#Components of a lesson]]
it("offers the components in the instructor's script", async () => {
  const db = await useDb();
  const scriptOf = (...guids: string[]) => ({ ...document, nodes: Object.fromEntries(guids.map((templateId, i) => [i, { templateId }])) }) as unknown as NodePenDocument;
  const change = (script: NodePenDocument) => db.update(definitions).set({ document: script }).where(eq(definitions.id, start));
  const offered = async (work?: NodePenDocument) => (await lessonTemplates(lesson, work)).map((template) => template.guid).sort();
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
  await as(teacher, (tx) => tx.update(lessons).set({ solutionId: solution!.id }).where(eq(lessons.id, lesson)));
  expect(await offered()).toEqual([used, added].sort());
  expect(await as(student, (tx) => tx.select().from(definitions).where(eq(definitions.id, solution!.id)))).toEqual([]);
  const [foreign] = await db.insert(definitions).values({ name: "Not theirs", document, workspaceId: "ws-other" }).returning();
  expect(await refusal(as(teacher, (tx) => tx.update(lessons).set({ solutionId: foreign!.id }).where(eq(lessons.id, lesson))))).toMatch(blocked);
  await as(teacher, (tx) => tx.update(lessons).set({ solutionId: null }).where(eq(lessons.id, lesson)));
  for (const { id } of [solution!, foreign!]) await db.delete(definitions).where(eq(definitions.id, id));

  await change(scriptOf());
  expect(await offered()).toHaveLength(defaultTemplates.gh.length);
  expect(await offered(scriptOf(used))).toHaveLength(defaultTemplates.gh.length);
  await change(document);
});

// @lat: [[tests#Tests#Courses#Another workspace]]
it("moves students' work along when the lesson gets another workspace", async () => {
  const db = await useDb();
  await db.insert(workspaces).values({ id: "ws-second", name: "Second", ownerId: "teacher" });
  await as(teacher, (tx) => moveWork(tx, eq(lessons.definitionId, start), "ws-second"));
  const [work] = await as(student, (tx) => tx.select({ workspaceId: definitions.workspaceId }).from(definitions));
  expect(work!.workspaceId).toBe("ws-second");
});

// @lat: [[tests#Tests#Courses#Progress is the student's]]
it("shows progress to the student and the instructor, with the student's address", async () => {
  await as(student, (db) => db.insert(progress).values({ lessonId: lesson, userId: "student", completedAt: new Date() }));
  const count = async (event: H3Event) => (await as(event, (db) => db.select().from(progress))).length;
  expect([await count(student), await count(teacher), await count(admin), await count(other), await count(stranger)]).toEqual([1, 1, 1, 0, 0]);
  expect(await as(teacher, (db) => db.update(progress).set({ completedAt: null }).returning())).toEqual([]);
  const emails = async (event: H3Event) => (await as(event, (db) => db.select({ id: users.id }).from(users))).map((row) => row.id).sort();
  expect(await emails(teacher)).toEqual(["student", "teacher"]);
  expect(await emails(other)).toEqual(["other"]);
  expect(nextLesson([{ id: 1, state: "done" }, { id: 2, state: "started" }, { id: 3, state: "new" }])).toMatchObject({ id: 2 });
});

// @lat: [[tests#Tests#Courses#Deleting a course]]
it("deletes lessons, work and progress with their course, and keeps the starting definition", async () => {
  await as(teacher, (db) => db.delete(courses).where(eq(courses.id, course)));
  const db = await useDb();
  expect((await db.select().from(definitions)).map((row) => row.id)).toEqual([start]);
  // What the student's runs cost is still the student's.
  expect((await as(student, (tx) => spendElsewhere("student", ["ws-student"], tx))).vercelUsd).toBe(4);
  expect([await db.select().from(progress), await db.select().from(runs), await db.select().from(enrolments)]).toEqual([[], [], []]);
});
