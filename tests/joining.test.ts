import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { betaPeople, cohorts, courses, enrolments, lessons, members, steps, users, workspaces } from "../server/db/schema";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { hasAccess, checkMayEnter, register, setBetaPlaces, setBlocked, betaPlaces, whoCanSignIn } = await import("../server/utils/beta");
const { joinByCode, keepStudents, library, offerByCode, publicCourse, removeStudent, setCourseLink } = await import("../server/utils/joining");
const { addCohort, setJoinLink } = await import("../server/utils/cohorts");
const { createOrganisation, setMember } = await import("../server/utils/organisations");
const { openStep } = await import("../server/utils/courses");

/** A new request each time, because one request asks OpenFGA only once. */
const by = (id: string) => ({ context: { user: { id, email: `${id}@example.com`, roles: [] } } }) as unknown as H3Event;
const visitor = () => ({ context: {} }) as unknown as H3Event;
const as = <T>(id: string, work: (db: Db) => Promise<T>) => access.asUser(by(id), work);
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
let course = "", step = "";
const change = async (values: Partial<typeof courses.$inferInsert>) => (await useDb()).update(courses).set(values).where(eq(courses.id, course));

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  vi.stubEnv("ALLOWED_EMAILS", "root@example.com");
  const db = await useDb();
  for (const id of ["root", "teacher", "ann", "ben", "cas"]) await db.insert(users).values({ id, email: `${id}@example.com`, roles: [id === "root" ? "admin" : id === "teacher" ? "instructor" : "student"] });
  await db.insert(workspaces).values({ id: "ws", name: "Workspace", ownerId: "teacher" });
});
beforeEach(async () => {
  const db = await useDb();
  await db.delete(courses);
  await db.delete(betaPeople);
  await setBetaPlaces(0);
  course = (await db.insert(courses).values({ title: "Course", instructorId: "teacher", isPublished: true, includedRuns: 5 }).returning())[0]!.id;
  const [lesson] = await db.insert(lessons).values({ courseId: course, title: "Lesson", position: 0 }).returning();
  step = (await db.insert(steps).values({ lessonId: lesson!.id, title: "Step", content: "Secret", position: 0 }).returning())[0]!.id;
});

// @lat: [[tests#Tests#Joining#Library]]
it("shows visitors only published courses that are open to everyone, and only what is in them", async () => {
  expect(await library()).toMatchObject([{ id: course, title: "Course", lessonCount: 1, stepCount: 1 }]);
  const shown = await publicCourse(visitor(), course);
  expect(shown).toMatchObject({ title: "Course", includedRuns: 5, hasJoined: false, tree: [{ title: "Lesson", items: [{ title: "Step" }] }] });
  for (const hidden of ["Secret", step, "teacher", "joinCode"]) expect(JSON.stringify([shown, await library()])).not.toContain(hidden);
  const organisationId = await createOrganisation(by("root"), "School", "education").then((made) => (made as { id: string }).id);
  for (const values of [{ isPublished: false }, { isOpen: false }, { organisationId }]) {
    await change({ isPublished: true, isOpen: true, organisationId: null, ...values });
    expect(await library()).toEqual([]);
    await expect(publicCourse(visitor(), course)).rejects.toThrow("not found");
  }
});

// @lat: [[tests#Tests#Joining#Invite link]]
it("lets in who has the course's link, also when it is closed, until there is a new one", async () => {
  await change({ isOpen: false });
  await expect(setCourseLink(by("ann"), course, true)).rejects.toThrow("not found");
  const { joinCode } = await setCourseLink(by("teacher"), course, true);
  expect(joinCode).toMatch(/^[\w-]{22}$/);
  expect(await offerByCode(visitor(), joinCode!)).toMatchObject({ id: course, title: "Course", cohort: null, hasJoined: false });
  await expect(openStep(by("ann"), step)).rejects.toThrow("not found");
  // Nobody can invite themselves.
  expect(await refusal(as("ann", (db) => db.insert(enrolments).values({ courseId: course, userId: "ann", isInvited: true })))).toMatch(/row-level security/);
  await expect(joinByCode(visitor(), joinCode!)).rejects.toThrow("signed out");
  expect(await joinByCode(by("ann"), joinCode!)).toEqual({ courseId: course });
  await joinByCode(by("ann"), joinCode!);
  expect(await openStep(by("ann"), step)).toMatchObject({ isEnrolled: true, includedRuns: 5 });
  expect(await offerByCode(by("ann"), joinCode!)).toMatchObject({ hasJoined: true });

  await setCourseLink(by("teacher"), course, true);
  await expect(joinByCode(by("ben"), joinCode!)).rejects.toThrow("doesn't work any more");
  expect(await openStep(by("ann"), step)).toMatchObject({ isEnrolled: true });
  // Taken out, they need the link again, and an unpublished course lets nobody in.
  await expect(removeStudent(by("ben"), course, "ann")).rejects.toThrow("not found");
  await removeStudent(by("teacher"), course, "ann");
  await expect(openStep(by("ann"), step)).rejects.toThrow("not found");
  await change({ isPublished: false });
  const again = (await setCourseLink(by("teacher"), course, true)).joinCode!;
  await expect(joinByCode(by("ann"), again)).rejects.toThrow("isn't open yet");
});

// @lat: [[tests#Tests#Joining#Closing a course]]
it("keeps the students of a course that stops being open, but not former members", async () => {
  await as("ann", (db) => db.insert(enrolments).values({ courseId: course, userId: "ann" }));
  await keepStudents(course);
  await change({ isOpen: false });
  expect(await openStep(by("ann"), step)).toMatchObject({ isEnrolled: true });
  await expect(openStep(by("ben"), step)).rejects.toThrow("not found");

  const db = await useDb();
  const { id: organisationId } = (await createOrganisation(by("root"), "School", "education")) as { id: string };
  await db.insert(members).values(["teacher", "ben"].map((userId) => ({ organisationId, userId, roles: [userId === "ben" ? ("student" as const) : ("instructor" as const)] })));
  await db.delete(enrolments);
  await change({ organisationId, isOpen: true });
  await as("ben", (tx) => tx.insert(enrolments).values({ courseId: course, userId: "ben" }));
  // In it since before, and not a member.
  await db.insert(enrolments).values({ courseId: course, userId: "cas" });
  await keepStudents(course);
  await change({ isOpen: false });
  expect(await openStep(by("ben"), step)).toMatchObject({ isEnrolled: true });
  await expect(openStep(by("cas"), step)).rejects.toThrow("not found");
  await setMember(by("root"), organisationId, "ben", null);
  await expect(openStep(by("ben"), step)).rejects.toThrow("not found");
});

// @lat: [[tests#Tests#Joining#Cohorts are optional]]
it("has cohorts only in courses that turned them on, each with a link of its own", async () => {
  const values = { name: "Autumn", startsAt: null, endsAt: null };
  await expect(addCohort(by("teacher"), course, values)).rejects.toThrow("Turn on cohorts");
  await change({ hasCohorts: true });
  const { id } = await addCohort(by("teacher"), course, values);
  const { joinCode } = await setJoinLink(by("teacher"), id, true);
  expect(await offerByCode(visitor(), joinCode!)).toMatchObject({ id: course, title: "Course", cohort: { name: "Autumn" }, hasJoined: false });
  await joinByCode(by("ann"), joinCode!);
  const db = await useDb();
  expect(await db.select({ cohortId: enrolments.cohortId, isInvited: enrolments.isInvited }).from(enrolments)).toEqual([{ cohortId: id, isInvited: false }]);
  // Their class list has them, so they are taken out there.
  await expect(removeStudent(by("teacher"), course, "ann")).rejects.toThrow("not found");
  expect(await db.$count(cohorts)).toBe(1);
});

// @lat: [[tests#Tests#Joining#Beta places]]
it("registers as many people as the beta has places, and keeps out who was blocked", async () => {
  await expect(checkMayEnter("new@example.com")).rejects.toThrow("isn't on the list");
  await expect(register("new@example.com")).rejects.toThrow("full");
  await setBetaPlaces(2);
  await checkMayEnter("new@example.com");
  // Asking for a code takes no place.
  expect(await betaPlaces()).toEqual({ places: 2, used: 0 });
  expect(await hasAccess("new@example.com")).toBe(false);
  // Who is on the list needs no place.
  await register("root@example.com");
  const tries = await Promise.all(["a", "b", "c", "d"].map((name) => refusal(register(`${name}@example.com`))));
  expect(tries.sort()).toEqual([...Array(2).fill("The beta is full at the moment"), "allowed", "allowed"]);
  const [first] = await (await useDb()).select().from(betaPeople);
  expect(await hasAccess(first!.email.toUpperCase())).toBe(true);
  await register(first!.email);
  // Closing it takes nobody's access away. Blocking does, at once, and for good.
  await setBetaPlaces(0);
  expect(await hasAccess(first!.email)).toBe(true);
  await setBetaPlaces(2);
  await setBlocked(first!.email, true);
  expect(await hasAccess(first!.email)).toBe(false);
  expect(await betaPlaces()).toEqual({ places: 2, used: 1 });
  await expect(checkMayEnter(first!.email)).rejects.toThrow("any more");
  await expect(register(first!.email)).rejects.toThrow("any more");
  const canSignIn = await whoCanSignIn([first!.email, "new@example.com", "root@example.com"]);
  expect([first!.email, "new@example.com", "root@example.com"].map(canSignIn)).toEqual([false, true, true]);
});

// @lat: [[tests#Tests#Joining#The beta is for admins]]
it("lets only admins change the beta or see who is in it", () => {
  for (const file of ["index.put.ts", "people.get.ts", "people.put.ts"]) expect(readFileSync(`server/api/beta/${file}`, "utf8")).toMatch(/if \(!\(await isAllowedTo\(event, "admin", "app:main"\)\)\) throw forbidden/);
  for (const bad of [-1, 1.5, "5", null, 100_001]) expect(() => input.toPlaces(bad)).toThrow();
});
