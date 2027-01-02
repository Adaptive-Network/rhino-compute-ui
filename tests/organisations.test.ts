import { eq, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { courses, definitions, fgaChanges, lessons, members, organisations, runs, sandboxes, steps, users, workspaces } from "../server/db/schema";
import { spendByWorkspace, usageOf } from "../server/compute/usage";
import { resendAll } from "../server/fga/sync";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import type { NodePenDocument } from "../shared/nodepen";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { acceptInvitation, createOrganisation, deleteInvitation, deleteOrganisation, invitationsOf, invite, setMember, toOrganisation } = await import("../server/utils/organisations");
const { usesOf } = await import("../server/utils/courses");

/** A new request each time, because one request asks OpenFGA only once. */
const by = (id: string) => ({ context: { user: { id, email: `${id}@Example.com`, roles: [] } } }) as unknown as H3Event;
const as = <T>(id: string, work: (db: Db) => Promise<T>, adding = {}) => access.asUser(by(id), work, adding);
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const spaces = (id: string) => as(id, async (db) => (await db.select({ id: workspaces.id }).from(workspaces)).map((row) => row.id).sort());
let school = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const id of ["root", "head", "teacher", "colleague", "pupil", "outsider"]) await db.insert(users).values({ id, email: `${id}@Example.com`, roles: id === "root" ? ["admin"] : ["student"] });
});
beforeEach(async () => {
  const db = await useDb();
  await db.update(steps).set({ definitionId: null });
  await db.delete(courses);
  await db.delete(definitions);
  await db.delete(workspaces);
  await db.delete(organisations);
  const [organisation] = await db.insert(organisations).values({ name: "School" }).returning();
  school = organisation!.id;
  await db.insert(members).values([["head", "owner"], ["teacher", "instructor"], ["colleague", "instructor"], ["pupil", "student"]].map(([userId, role]) => ({ organisationId: school, userId: userId!, roles: [role as "owner"] })));
  await db.insert(workspaces).values([{ id: "shared", name: "Shared", ownerId: "teacher", organisationId: school }, { id: "private", name: "Private", ownerId: "teacher" }]);
});

// @lat: [[tests#Tests#Organisations#Invitations]]
it("lets in only the person with the invited address, in the role they were invited for", async () => {
  await expect(createOrganisation(by("teacher"), "Mine", "business")).rejects.toThrow("Only admins of the app");
  const { id } = await createOrganisation(by("root"), "New", "business");
  await expect(invite(by("pupil"), school, "outsider@example.com", ["student"])).rejects.toThrow("Only admins of the organisation");
  await expect(invite(by("outsider"), school, "outsider@example.com", ["owner"])).rejects.toThrow("not found");
  await expect(invite(by("head"), school, "pupil@example.com", ["student"])).rejects.toThrow("already");
  const invitation = (await invite(by("root"), id, "outsider@example.com", ["instructor"]))!;
  expect(await invitationsOf(by("outsider"))).toEqual([{ id: invitation.id, organisation: "New", role: "instructor" }]);
  await expect(acceptInvitation(by("pupil"), invitation.id)).rejects.toThrow("not found");
  await expect(deleteInvitation(by("pupil"), invitation.id)).rejects.toThrow("not found");
  await expect(toOrganisation(by("outsider"), id)).rejects.toThrow("not found");
  expect(await acceptInvitation(by("outsider"), invitation.id)).toBe(id);
  expect(await toOrganisation(by("outsider"), id)).toBe(id);
  await expect(acceptInvitation(by("outsider"), invitation.id)).rejects.toThrow("not found");
  const declined = (await invite(by("root"), id, "pupil@example.com", ["admin"]))!;
  await deleteInvitation(by("pupil"), declined.id);
  expect(await invitationsOf(by("pupil"))).toEqual([]);
});

// @lat: [[tests#Tests#Organisations#Owners]]
it("leaves owners to owners, and always one of them", async () => {
  await setMember(by("head"), school, "colleague", ["admin"]);
  await expect(setMember(by("colleague"), school, "head", ["student"])).rejects.toThrow("Only owners");
  await expect(setMember(by("colleague"), school, "head", null)).rejects.toThrow("Only owners");
  await expect(setMember(by("colleague"), school, "colleague", ["owner"])).rejects.toThrow("Only owners");
  await expect(invite(by("colleague"), school, "outsider@example.com", ["owner"])).rejects.toThrow("Only owners");
  await expect(setMember(by("teacher"), school, "teacher", ["admin"])).rejects.toThrow("Only admins");
  for (const roles of [null, ["admin" as const]]) await expect(setMember(by("head"), school, "head", roles)).rejects.toThrow("someone else an owner");
  await setMember(by("head"), school, "colleague", ["owner"]);
  await setMember(by("head"), school, "head", null);
  expect(await spaces("head")).toEqual([]);
  await expect(deleteOrganisation(by("colleague"), school)).rejects.toThrow("courses and workspaces first");
});

// @lat: [[tests#Tests#Organisations#Shared workspaces]]
it("shares an organisation's workspace with its instructors, and its settings with admins", async () => {
  expect(await Promise.all(["root", "head", "teacher", "colleague", "pupil", "outsider"].map(spaces))).toEqual([[], ["shared"], ["private", "shared"], ["shared"], [], []]);
  await as("colleague", (db) => db.insert(definitions).values({ name: "Ours", document: {} as NodePenDocument, workspaceId: "shared" }));
  expect(await as("teacher", (db) => db.update(definitions).set({ name: "Changed" }).returning({ name: definitions.name }))).toEqual([{ name: "Changed" }]);
  expect(await as("colleague", (db) => db.update(workspaces).set({ name: "x" }).returning({ id: workspaces.id }))).toEqual([]);
  await expect(access.managedWorkspace(by("colleague"), "shared")).rejects.toThrow("Only admins");
  expect((await access.managedWorkspace(by("head"), "shared")).id).toBe("shared");
  expect(await refusal(as("pupil", (db) => db.insert(definitions).values({ name: "x", document: {} as NodePenDocument, workspaceId: "shared" })))).toMatch(/row-level security/);
  // Nobody moves a workspace, or has someone else pay for a new one.
  expect(await refusal(as("head", (db) => db.update(workspaces).set({ organisationId: null })))).toMatch(/permission denied/);
  expect(await refusal(as("head", (db) => db.insert(workspaces).values({ id: "new", name: "x", ownerId: "teacher" }), { workspaces_manage: "new", workspaces_use: "new" }))).toMatch(/row-level security/);
});

// @lat: [[tests#Tests#Organisations#Courses for members]]
it("shows an organisation's published courses to its members only", async () => {
  const db = await useDb();
  const [course] = await db.insert(courses).values({ title: "Inside", instructorId: "teacher", organisationId: school }).returning();
  const seen = (id: string) => as(id, async (tx) => (await tx.select({ title: courses.title }).from(courses)).length);
  const everyone = () => Promise.all(["head", "teacher", "colleague", "pupil", "outsider"].map(seen));
  expect(await everyone()).toEqual([1, 1, 0, 0, 0]);
  await as("teacher", (tx) => tx.update(courses).set({ isPublished: true }).where(eq(courses.id, course!.id)));
  expect(await everyone()).toEqual([1, 1, 1, 1, 0]);
  expect((await access.accessOf(by("pupil"))).courses_join).toEqual([course!.id]);
  expect((await access.accessOf(by("colleague"))).courses_join).toEqual([]);
});

// @lat: [[tests#Tests#Organisations#Students' work]]
it("shows students' work to who teaches the course, and not to everyone in its workspace", async () => {
  const db = await useDb();
  const [course] = await db.insert(courses).values({ title: "Inside", instructorId: "teacher", organisationId: school, isPublished: true }).returning();
  const [lesson] = await db.insert(lessons).values({ courseId: course!.id, title: "Lesson", position: 0 }).returning();
  const document = {} as NodePenDocument;
  const [start] = await db.insert(definitions).values({ name: "Start", document, workspaceId: "shared" }).returning();
  const [step] = await db.insert(steps).values({ lessonId: lesson!.id, title: "Step", position: 0, definitionId: start!.id }).returning();
  const [work] = await db.insert(definitions).values({ name: "Work", document, workspaceId: "shared", stepId: step!.id, learnerId: "pupil" }).returning();
  await db.insert(runs).values({ kind: "solve", definitionId: work!.id, workspaceId: "shared", userId: "pupil" });
  const seen = (id: string) => as(id, async (tx) => [(await tx.select({ name: definitions.name }).from(definitions)).map((row) => row.name).sort().join(), (await tx.select({ id: runs.id }).from(runs)).length]);
  expect(await Promise.all(["teacher", "head", "colleague", "pupil", "root", "outsider"].map(seen))).toEqual([["Start,Work", 1], ["Start,Work", 1], ["Start", 0], ["Work", 1], ["", 0], ["", 0]]);
  // A colleague may edit the script, but not take it out of someone's course.
  await expect(usesOf(by("colleague"), start!.id)).rejects.toThrow("Someone else's course");
  expect(await usesOf(by("teacher"), start!.id)).toMatchObject([{ title: "Step", isStart: true }]);
});

// @lat: [[tests#Tests#Organisations#Spend]]
it("counts builds in a shared workspace for who made it, and runs for who started them", async () => {
  const db = await useDb();
  const box = { workspaceId: "shared", region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 1, durationMs: 1000, rhinoUsd: 0, createdAt: new Date() };
  await db.insert(sandboxes).values([{ ...box, name: "build", userId: null, vercelUsd: 1 }, { ...box, name: "mine", userId: "teacher", vercelUsd: 2 }, { ...box, name: "theirs", userId: "colleague", vercelUsd: 4 }]);
  const spent = (id: string) => as(id, async (tx) => (await spendByWorkspace(["shared"], id, tx)).shared?.vercelUsd);
  expect(await Promise.all(["teacher", "colleague", "head"].map(spent))).toEqual([3, 4, undefined]);
  vi.stubEnv("LOCAL_COMPUTE_URL", "");
  const usage = (id: string) => usageOf("shared", id, async function* () { yield* []; });
  expect((await usage("teacher")).spend.vercelUsd).toBe(3);
  expect((await usage("colleague")).spend.vercelUsd).toBe(4);
  vi.unstubAllEnvs();
  await db.delete(sandboxes);
});

// @lat: [[tests#Tests#Organisations#Leaving]]
it("ends with the next request what came from being a member", async () => {
  expect(await spaces("teacher")).toEqual(["private", "shared"]);
  await setMember(by("teacher"), school, "teacher", null);
  expect(await spaces("teacher")).toEqual(["private"]);
});

// @lat: [[tests#Tests#Organisations#When OpenFGA is away]]
it("refuses everything while OpenFGA can't be reached, and loses no change", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await spaces("teacher")).toHaveLength(2);
  const db = await useDb();
  vi.stubEnv("OPENFGA_URL", "http://127.0.0.1:1/");
  await db.delete(members).where(eq(members.userId, "teacher"));
  await expect(spaces("teacher")).rejects.toThrow("Couldn't check your permissions");
  expect((await db.select().from(fgaChanges)).map(({ isDelete, user, relation }) => ({ isDelete, user, relation }))).toEqual([{ isDelete: true, user: "user:teacher", relation: "instructor" }]);
  vi.unstubAllEnvs();
  expect(await spaces("teacher")).toEqual(["private"]);
  expect(await db.select().from(fgaChanges)).toEqual([]);
  log.mockRestore();
});

// @lat: [[tests#Tests#Organisations#An answer that got lost]]
it("sends a change again when it can't know that it arrived", async () => {
  await spaces("teacher");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const db = await useDb();
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (...request: Parameters<typeof fetch>) => {
    const answer = await real(...request);
    if (String(request[0]).endsWith("/write")) throw new Error("The connection was lost");
    return answer;
  });
  await db.update(members).set({ roles: ["student"] }).where(eq(members.userId, "teacher"));
  await expect(spaces("teacher")).rejects.toThrow("Couldn't check your permissions");
  vi.stubGlobal("fetch", real);
  // Given back meanwhile, so the same relation is removed twice and added once.
  await db.update(members).set({ roles: ["instructor"] }).where(eq(members.userId, "teacher"));
  expect(await spaces("teacher")).toEqual(["private", "shared"]);
  await db.delete(members).where(eq(members.userId, "teacher"));
  expect(await spaces("teacher")).toEqual(["private"]);
  log.mockRestore();
});

// @lat: [[tests#Tests#Organisations#During a long request]]
it("asks again when a request lasts", async () => {
  const db = await useDb();
  const [teacher, root] = [by("teacher"), by("root")];
  const look = (tx: Db) => tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, "shared"));
  const shared = (event: H3Event) => access.asUser(event, look);
  const everyone = (event: H3Event) => access.asUser(event, (tx) => tx.select({ id: users.id }).from(users));
  const mayRead = access.stillFinds(teacher, look);
  await access.accessOf(root);
  root.context.user!.roles = ["admin"];
  expect([(await shared(teacher)).length, (await everyone(root)).length > 1, await mayRead()]).toEqual([1, true, true]);
  await db.delete(members).where(eq(members.userId, "teacher"));
  await db.update(users).set({ roles: ["student"] }).where(eq(users.id, "root"));
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2500);
  try {
    expect([await shared(teacher), await mayRead()]).toEqual([[], false]);
    expect(await everyone(root)).toEqual([{ id: "root" }]);
    expect(root.context.user!.roles).toEqual(["student"]);
  } finally {
    clock.mockRestore();
    await db.update(users).set({ roles: ["admin"] }).where(eq(users.id, "root"));
  }
});

// @lat: [[tests#Tests#Organisations#Events of a run]]
it("stops sending a run's events to someone who lost access", async () => {
  const db = await useDb();
  const [run] = await db.insert(runs).values({ kind: "build", workspaceId: "shared", userId: "teacher", status: "running", workflowRunId: "workflow" }).returning();
  let write!: (value: string) => void;
  const events = new ReadableStream<string>({ start: (controller) => void (write = (value) => controller.enqueue(value)) });
  vi.doMock("workflow/api", () => ({ getRun: () => ({ getReadable: () => events }) }));
  const sent: string[] = [];
  const closed = Promise.withResolvers<void>();
  const stream = { onClosed: () => {}, send: () => {}, push: async ({ event, data }: { event?: string; data: string }) => void sent.push(event ?? data), close: async () => closed.resolve() };
  for (const [name, value] of Object.entries({ tables: { runs }, defineEventHandler: (handler: unknown) => handler, uuidParam: () => run!.id, getHeader: () => undefined, createEventStream: () => stream })) vi.stubGlobal(name, value);
  const { default: route } = await import("../server/api/runs/[id]/events.get");
  await route(by("teacher") as never);
  write("first");
  await vi.waitFor(() => expect(sent).toEqual(['"first"']));
  await db.delete(members).where(eq(members.userId, "teacher"));
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 2500);
  write("second");
  await closed.promise;
  clock.mockRestore();
  // Without an end either, so the browser asks again and is refused.
  expect(sent).toEqual(['"first"']);
  await expect(route(by("teacher") as never)).rejects.toThrow("Run not found");
});

// @lat: [[tests#Tests#Organisations#Removed while OpenFGA is filled]]
it("doesn't bring back what was removed while everything was sent again", async () => {
  await spaces("teacher");
  const db = await useDb();
  // The removal took its number first, but wasn't committed yet when everything was read.
  const number = (await db.execute(sql`select nextval(pg_get_serial_sequence('fga_changes', 'id')) as id`)) as unknown as { rows?: { id: string }[] } & { id: string }[];
  await db.transaction((tx) => resendAll(tx));
  await db.delete(members).where(eq(members.userId, "teacher"));
  await db.update(fgaChanges).set({ id: Number((number.rows ?? number)[0]!.id) }).where(eq(fgaChanges.isDelete, true));
  expect(await spaces("teacher")).toEqual(["private"]);
});

// @lat: [[tests#Tests#Organisations#Starting over with OpenFGA]]
it("can fill an empty OpenFGA from the database", async () => {
  await spaces("head");
  const db = await useDb();
  await db.execute(sql`delete from fga_models`);
  delete (globalThis as { __fgaStore?: unknown }).__fgaStore;
  expect(await Promise.all(["head", "teacher", "pupil"].map(spaces))).toEqual([["shared"], ["private", "shared"], []]);
  expect((await access.accessOf(by("root"))).organisations_manage).toEqual([school]);
});

// @lat: [[tests#Tests#Organisations#A kind that is off]]
it("hides a kind that is switched off from everyone, and loses nothing", async () => {
  const db = await useDb();
  const [course] = await db.insert(courses).values({ title: "Inside", instructorId: "teacher", organisationId: school, isPublished: true }).returning();
  const seen = async (id: string) => {
    const { organisations_view, courses_view, workspaces_use } = await access.accessOf(by(id));
    return [organisations_view.includes(school), courses_view.includes(course!.id), workspaces_use.includes("shared")];
  };
  await invite(by("head"), school, "outsider@example.com", ["student"]);
  const [invitation] = await invitationsOf(by("outsider"));
  expect(await seen("teacher")).toEqual([true, true, true]);

  // The school is a business here, as its type says.
  vi.stubEnv("ORGANISATION_KINDS", "Education, nonsense");
  expect(access.organisationKinds()).toEqual(["education"]);
  for (const id of ["teacher", "head", "root"]) expect(await seen(id)).toEqual([false, false, false]);
  expect(await spaces("teacher")).toEqual(["private"]);
  expect(await as("teacher", (tx) => tx.select({ id: courses.id }).from(courses))).toEqual([]);
  expect(await invitationsOf(by("outsider"))).toEqual([]);
  await expect(acceptInvitation(by("outsider"), invitation!.id)).rejects.toThrow("Invitation");
  await expect(toOrganisation(by("teacher"), school)).rejects.toThrow("Organisation");
  await expect(createOrganisation(by("root"), "Office", "business")).rejects.toThrow("switched off");
  // Without the setting, everything but the global one is off.
  vi.stubEnv("ORGANISATION_KINDS", undefined);
  await expect(createOrganisation(by("root"), "University", "education")).rejects.toThrow("switched off");

  vi.stubEnv("ORGANISATION_KINDS", "business");
  expect(await seen("teacher")).toEqual([true, true, true]);
  expect(await invitationsOf(by("outsider"))).toHaveLength(1);
  vi.unstubAllEnvs();
});
