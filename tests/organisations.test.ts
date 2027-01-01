import { eq, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { courses, definitions, fgaChanges, members, organisations, users, workspaces } from "../server/db/schema";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import type { NodePenDocument } from "../shared/nodepen";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { acceptInvitation, createOrganisation, deleteInvitation, deleteOrganisation, invitationsOf, invite, setMember, toOrganisation } = await import("../server/utils/organisations");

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
  await db.delete(definitions);
  await db.delete(courses);
  await db.delete(workspaces);
  await db.delete(organisations);
  const [organisation] = await db.insert(organisations).values({ name: "School" }).returning();
  school = organisation!.id;
  await db.insert(members).values([["head", "owner"], ["teacher", "instructor"], ["colleague", "instructor"], ["pupil", "student"]].map(([userId, role]) => ({ organisationId: school, userId: userId!, roles: [role as "owner"] })));
  await db.insert(workspaces).values([{ id: "shared", name: "Shared", ownerId: "teacher", organisationId: school }, { id: "private", name: "Private", ownerId: "teacher" }]);
});

// @lat: [[tests#Tests#Organisations#Invitations]]
it("lets in only the person with the invited address, in the role they were invited for", async () => {
  await expect(createOrganisation(by("teacher"), "Mine")).rejects.toThrow("Only admins of the app");
  const { id } = await createOrganisation(by("root"), "New");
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

// @lat: [[tests#Tests#Organisations#Starting over with OpenFGA]]
it("can fill an empty OpenFGA from the database", async () => {
  await spaces("head");
  const db = await useDb();
  await db.execute(sql`delete from fga_models`);
  delete (globalThis as { __fgaStore?: unknown }).__fgaStore;
  expect(await Promise.all(["head", "teacher", "pupil"].map(spaces))).toEqual([["shared"], ["private", "shared"], []]);
  expect((await access.accessOf(by("root"))).organisations_manage).toEqual([school]);
});
