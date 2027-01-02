import { eq, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type Db, useDb } from "../server/db/index";
import { classList, cohortInstructors, cohorts, courses, definitions, enrolments, lessons, members, organisations, progress, runs, steps, streams, users, workspaces } from "../server/db/schema";
import * as access from "../server/utils/access";
import * as input from "../server/utils/input";
import { parseClassList } from "../shared/class-list";
import { cohortState } from "../shared/cohorts";
import type { NodePenDocument } from "../shared/nodepen";

// Nitro provides these everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));
for (const [name, value] of Object.entries({ ...access, ...input })) vi.stubGlobal(name, value);
const { addCohort, addCohortInstructor, addToClassList, changeCohort, cohortByCode, cohortDetails, cohortsOf, deleteCohort, deleteStream, joinAsListed, joinByLink, removeCohortInstructor, removeFromClassList, saveStream, setJoinLink, setStream, taughtClass, waitingCohorts } = await import("../server/utils/cohorts");
const { createOrganisation, setMember, setOrganisationType } = await import("../server/utils/organisations");
const { checkCohortRuns, openStep, taughtCourse } = await import("../server/utils/courses");
const { courseInsights, courseUse } = await import("../server/utils/course-insights");

/** A new request each time, because one request asks OpenFGA only once. */
const by = (id: string) => ({ context: { user: { id, email: `${id}@Example.com`, roles: [] } } }) as unknown as H3Event;
const as = <T>(id: string, work: (db: Db) => Promise<T>) => access.asUser(by(id), work);
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const person = (id: string, name = "") => ({ email: `${id}@example.com`, name });
const DAY = 86_400_000;
const day = (shift: number) => new Date(Date.now() + shift * DAY);
const always = { startsAt: null, endsAt: null };
let course = "", step = "", autumn = "", spring = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // See row-security.test.ts.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const id of ["root", "teacher", "tutor", "ann", "ben", "cas"]) await db.insert(users).values({ id, email: `${id}@Example.com`, roles: [id === "root" ? "admin" : id === "teacher" || id === "tutor" ? "instructor" : "student"] });
  await db.insert(workspaces).values({ id: "ws", name: "Workspace", ownerId: "teacher" });
});
beforeEach(async () => {
  const db = await useDb();
  await db.delete(courses);
  await db.delete(definitions);
  await db.update(users).set({ roles: ["instructor"] }).where(eq(users.id, "tutor"));
  course = (await db.insert(courses).values({ title: "Course", instructorId: "teacher", isPublished: true, isOpen: false, hasCohorts: true }).returning())[0]!.id;
  const [lesson] = await db.insert(lessons).values({ courseId: course, title: "Lesson", position: 0 }).returning();
  step = (await db.insert(steps).values({ lessonId: lesson!.id, title: "Step", position: 0 }).returning())[0]!.id;
  autumn = (await addCohort(by("teacher"), course, { name: "Autumn", ...always })).id;
  spring = (await addCohort(by("teacher"), course, { name: "Spring", ...always })).id;
});
const enlist = async (cohort: string, ...ids: string[]) => {
  await addToClassList(by("teacher"), cohort, ids.map((id) => person(id)));
  for (const id of ids) await joinAsListed(by(id), cohort);
};

// @lat: [[tests#Tests#Cohorts#Reading a class list]]
it("finds people in what student systems, spreadsheets and mail programs give", () => {
  const read = (text: string) => parseClassList(text).people.map(({ email, name }) => (name ? `${name} <${email}>` : email));
  expect(read("\uFEFFStudent,ID,SIS Login ID,Section\r\n\"Lovelace, Ada\",1,Ada@Uni.edu,A\r\n\"Hopper, Grace\",2,grace@uni.edu,A\r\n")).toEqual(["Ada Lovelace <ada@uni.edu>", "Grace Hopper <grace@uni.edu>"]);
  expect(read("First name;Surname;Email address\nAda;Lovelace;ada@uni.edu")).toEqual(["Ada Lovelace <ada@uni.edu>"]);
  expect(read("last_name\tfirst_name\temail\nHopper\tGrace\tgrace@uni.edu")).toEqual(["Grace Hopper <grace@uni.edu>"]);
  expect(read("Ada Lovelace\tada@uni.edu\nGrace Hopper\tgrace@uni.edu")).toEqual(["Ada Lovelace <ada@uni.edu>", "Grace Hopper <grace@uni.edu>"]);
  // As Outlook and Gmail copy them.
  for (const separator of ["; ", ", "]) expect(read(`"Hopper, Grace" <grace@uni.edu>${separator}ada@uni.edu`)).toEqual(["Grace Hopper <grace@uni.edu>", "ada@uni.edu"]);
  expect(read("ada@uni.edu\n\nADA@uni.edu\ngrace@uni.edu")).toEqual(["ada@uni.edu", "grace@uni.edu"]);
  expect(read("Ada Lovelace <ada@uni.edu>; Grace <grace@uni.edu>")).toEqual(["Ada Lovelace <ada@uni.edu>", "Grace <grace@uni.edu>"]);
  expect(parseClassList("Name,Email\nAda,ada@uni.edu\nNobody,\nBad,not-an-address")).toMatchObject({ people: [{ name: "Ada" }], skipped: ["Nobody", "Bad, not-an-address"] });
  // The stream comes along, whatever the student system calls it, and only from a column with a header.
  const streamsIn = (text: string) => parseClassList(text).people.map(({ stream }) => stream);
  for (const header of ["Stream", "Tutorial", "Group", "Section"]) expect(streamsIn(`Name,Email,${header}\nAda,ada@uni.edu,Monday 10:00\nGrace,grace@uni.edu,`)).toEqual(["Monday 10:00", ""]);
  expect(streamsIn("Ada,ada@uni.edu,Monday")).toEqual([""]);
  expect(parseClassList("")).toEqual({ people: [], skipped: [] });
  for (const bad of ["x", [{ email: "nope" }], [null], Array(1001).fill(person("ann"))]) expect(() => input.toClassmates(bad)).toThrow();
  expect(input.toClassmates([{ email: "A@b.co" }, { email: "a@b.co", name: "A" }])).toEqual([{ email: "a@b.co", name: "A", streamId: null }]);
});

// @lat: [[tests#Tests#Cohorts#Joining from the class list]]
it("lets in only who is on the class list, and not before they say so", async () => {
  expect(await addToClassList(by("teacher"), autumn, [person("ann"), person("ben", "Ben")])).toEqual({ added: 2 });
  // Adding them again keeps a name that is there.
  expect(await addToClassList(by("teacher"), autumn, [person("ann", "Ann"), person("ben")])).toEqual({ added: 0 });
  expect((await cohortDetails(by("teacher"), autumn)).people).toMatchObject([{ name: "Ann", hasJoined: false }, { name: "Ben", hasJoined: false }]);
  expect(await waitingCohorts(by("ann"))).toMatchObject([{ id: autumn, name: "Autumn", course: "Course" }]);
  expect(await waitingCohorts(by("cas"))).toEqual([]);
  await expect(openStep(by("ann"), step)).rejects.toThrow("not found");
  await expect(joinAsListed(by("cas"), autumn)).rejects.toThrow("not found");
  await expect(addToClassList(by("ann"), autumn, [person("cas")])).rejects.toThrow("not found");
  expect(await refusal(as("ann", (db) => db.insert(enrolments).values({ courseId: course, userId: "ann", cohortId: autumn })))).toMatch(/row-level security/);

  await joinAsListed(by("ann"), autumn);
  expect(await waitingCohorts(by("ann"))).toEqual([]);
  expect(await openStep(by("ann"), step)).toMatchObject({ isEnrolled: true, cohort: { name: "Autumn" } });
  // A student reads neither the list nor the other cohorts.
  expect(await as("ann", (db) => db.select().from(classList))).toEqual([]);
  expect((await as("ann", (db) => db.select({ id: cohorts.id }).from(cohorts)))).toEqual([{ id: autumn }]);

  await removeFromClassList(by("teacher"), autumn, "ann@example.com");
  await expect(openStep(by("ann"), step)).rejects.toThrow("not found");
  const db = await useDb();
  await db.update(courses).set({ isPublished: false });
  expect(await waitingCohorts(by("ben"))).toEqual([]);
  await expect(joinAsListed(by("ben"), autumn)).rejects.toThrow("isn't open yet");
});

// @lat: [[tests#Tests#Cohorts#Joining with the link]]
it("lets in who has the link, until there is a new one", async () => {
  const { joinCode } = await setJoinLink(by("teacher"), autumn, true);
  expect(joinCode).toMatch(/^[\w-]{22}$/);
  expect(await cohortByCode(by("ann"), joinCode!)).toMatchObject({ name: "Autumn", hasJoined: false });
  expect(await joinByLink(by("ann"), joinCode!)).toEqual({ courseId: course });
  expect((await cohortDetails(by("teacher"), autumn)).people).toMatchObject([{ email: "ann@example.com", hasJoined: true }]);
  const second = (await setJoinLink(by("teacher"), autumn, true)).joinCode!;
  await expect(joinByLink(by("ben"), joinCode!)).rejects.toThrow("doesn't work any more");
  await setJoinLink(by("teacher"), autumn, false);
  await expect(joinByLink(by("ben"), second)).rejects.toThrow("doesn't work any more");
  // Who joined already stays.
  expect(await openStep(by("ann"), step)).toMatchObject({ isEnrolled: true });
});

// @lat: [[tests#Tests#Cohorts#Dates]]
it("opens with the first day, and stops runs after the last", async () => {
  const state = (from: number | null, to: number | null) => cohortState({ startsAt: from === null ? null : day(from), endsAt: to === null ? null : day(to) });
  expect([state(null, null), state(1, 2), state(-1, 1), state(-2, -1), state(null, -1), state(1, null)]).toEqual(["running", "upcoming", "running", "ended", "ended", "upcoming"]);
  await expect(changeCohort(by("teacher"), autumn, { startsAt: day(2), endsAt: day(1) })).rejects.toThrow("end after it starts");
  await enlist(autumn, "ann");
  await changeCohort(by("teacher"), autumn, { startsAt: day(1) });
  await expect(openStep(by("ann"), step)).rejects.toThrow("Autumn hasn't started yet");
  await expect(changeCohort(by("teacher"), autumn, { endsAt: day(-1) })).rejects.toThrow("end after it starts");
  await changeCohort(by("teacher"), autumn, { startsAt: day(-2), endsAt: day(-1) });
  const opened = await openStep(by("ann"), step);
  expect(() => checkCohortRuns(opened.cohort)).toThrow("Autumn has ended");
  expect(() => checkCohortRuns(null)).not.toThrow();
  await addToClassList(by("teacher"), autumn, [person("ben")]);
  expect(await waitingCohorts(by("ben"))).toEqual([]);
  await expect(joinAsListed(by("ben"), autumn)).rejects.toThrow("has ended");
  // Another term, with the progress from the last one.
  await as("ann", (db) => db.insert(progress).values({ stepId: step, userId: "ann" }));
  await enlist(spring, "ann");
  expect(await openStep(by("ann"), step)).toMatchObject({ cohort: { name: "Spring" } });
  expect(await as("ann", (db) => db.select().from(progress))).toHaveLength(1);
});

// @lat: [[tests#Tests#Cohorts#One cohort at a time]]
it("keeps a student in one running cohort of a course", async () => {
  await enlist(autumn, "ann");
  await addToClassList(by("teacher"), spring, [person("ann")]);
  await expect(joinAsListed(by("ann"), spring)).rejects.toThrow("in Autumn already");
  const db = await useDb();
  // Someone who joined the course on their own can still come in.
  await db.update(courses).set({ isOpen: true });
  await as("ben", (tx) => tx.insert(enrolments).values({ courseId: course, userId: "ben" }));
  await enlist(spring, "ben");
  expect((await cohortsOf(by("teacher"), course)).map(({ name, listed, joined }) => [name, listed, joined])).toEqual([["Autumn", 1, 1], ["Spring", 2, 1]]);
  // Without its cohort, a closed course is gone for them.
  await deleteCohort(by("teacher"), spring);
  expect(await openStep(by("ben"), step)).toMatchObject({ isEnrolled: true, cohort: null });
  await db.update(courses).set({ isOpen: false });
  await expect(openStep(by("ben"), step)).rejects.toThrow("not found");
});

// @lat: [[tests#Tests#Cohorts#Instructors of a cohort]]
it("shows an instructor of a cohort its students and nobody else's", async () => {
  const db = await useDb();
  await enlist(autumn, "ann");
  await enlist(spring, "ben");
  const document = {} as NodePenDocument;
  for (const learnerId of ["ann", "ben"]) {
    await db.insert(progress).values({ stepId: step, userId: learnerId });
    const [work] = await db.insert(definitions).values({ name: learnerId, document, workspaceId: "ws", stepId: step, learnerId }).returning();
    await db.insert(runs).values({ kind: "solve", definitionId: work!.id, workspaceId: "ws", userId: learnerId });
  }
  await expect(addCohortInstructor(by("teacher"), autumn, "ann@example.com")).rejects.toThrow("no instructor with this address");
  await expect(addCohortInstructor(by("tutor"), autumn, "tutor@example.com")).rejects.toThrow("not found");
  await addCohortInstructor(by("teacher"), autumn, "tutor@example.com");

  const seen = (id: string) => as(id, async (tx) => [
    (await tx.select({ id: enrolments.userId }).from(enrolments)).map((row) => row.id),
    (await tx.select({ id: progress.userId }).from(progress)).map((row) => row.id),
    (await tx.select({ id: definitions.learnerId }).from(definitions).where(access.visibleTo(tx, by(id).context.user!))).map((row) => row.id),
    (await tx.select({ id: runs.userId }).from(runs).where(access.runsOf(tx, by(id).context.user!))).map((row) => row.id),
    (await tx.select({ id: cohorts.name }).from(cohorts)).map((row) => row.id),
  ].map((list) => list.sort().join()));
  expect(await seen("tutor")).toEqual(["ann", "ann", "ann", "ann", "Autumn"]);
  expect(await seen("teacher")).toEqual(["ann,ben", "ann,ben", "ann,ben", "ann,ben", "Autumn,Spring"]);
  // An admin of the app sees progress, but no work.
  expect(await seen("root")).toEqual(["ann,ben", "ann,ben", "", "", "Autumn,Spring"]);
  expect((await as("tutor", (tx) => tx.select({ id: users.id }).from(users))).map((row) => row.id).sort()).toEqual(["ann", "tutor"]);
  expect(await as("tutor", (tx) => tx.update(definitions).set({ name: "x" }).returning())).toEqual([]);

  await expect(taughtClass(by("tutor"), course, {})).rejects.toThrow("not found");
  await expect(taughtClass(by("tutor"), course, { cohortId: spring })).rejects.toThrow("not found");
  expect(await taughtClass(by("tutor"), course, { cohortId: autumn })).toEqual({ courseId: course, cohortId: autumn });
  expect([...(await courseUse(course, { cohortId: autumn })).students.keys()]).toEqual(["ann"]);
  expect([await courseInsights(course, { cohortId: autumn }), await courseInsights(course)].map((row) => [row.students, row.runs, row.lessons[0]!.started])).toEqual([[1, 1, 1], [2, 2, 2]]);

  // They keep the class list, but change neither the cohort nor the course.
  await addToClassList(by("tutor"), autumn, [person("cas")]);
  await expect(changeCohort(by("tutor"), autumn, { name: "Mine" })).rejects.toThrow("Only the course's instructor");
  await expect(addToClassList(by("tutor"), spring, [person("cas")])).rejects.toThrow("not found");
  await expect(taughtCourse(by("tutor"), course)).rejects.toThrow("not found");
  expect(await openStep(by("tutor"), step)).toMatchObject({ isEnrolled: false, isTaught: false, dailyRuns: null, cohort: null, isStaff: true });
  expect(await openStep(by("ann"), step)).toMatchObject({ isStaff: false });
  expect(await refusal(as("tutor", (tx) => tx.delete(classList)))).toMatch(/permission denied/);

  // Losing the role takes the cohort away too.
  await db.update(users).set({ roles: ["student"] }).where(eq(users.id, "tutor"));
  await expect(cohortDetails(by("tutor"), autumn)).rejects.toThrow("not found");
  await db.update(users).set({ roles: ["instructor"] }).where(eq(users.id, "tutor"));
  await removeCohortInstructor(by("teacher"), autumn, "tutor");
  await expect(cohortDetails(by("tutor"), autumn)).rejects.toThrow("not found");
});

// @lat: [[tests#Tests#Cohorts#An organisation's course]]
it("opens an organisation's course to a cohort without making its students members", async () => {
  const db = await useDb();
  const [school] = await db.insert(organisations).values({ name: "School" }).returning();
  await db.insert(members).values({ organisationId: school!.id, userId: "teacher", roles: ["instructor"] });
  const [inside] = await db.insert(courses).values({ title: "Inside", instructorId: "teacher", organisationId: school!.id, isPublished: true, hasCohorts: true }).returning();
  const { id } = await addCohort(by("teacher"), inside!.id, { name: "Guests", ...always });
  // An instructor of the app isn't one of the school.
  await expect(addCohortInstructor(by("teacher"), id, "tutor@example.com")).rejects.toThrow("no instructor with this address");
  await enlist(id, "ann");
  expect((await as("ann", (tx) => tx.select({ title: courses.title }).from(courses))).map((row) => row.title)).toEqual(["Inside"]);
  expect((await access.accessOf(by("ann"))).organisations_view).toEqual([]);
  expect((await access.accessOf(by("ben"))).courses_view).toEqual([]);
  // A new OpenFGA learns about cohorts from the database.
  await db.insert(cohortInstructors).values({ cohortId: autumn, userId: "tutor" });
  await db.execute(sql`delete from fga_models`);
  delete (globalThis as { __fgaStore?: unknown }).__fgaStore;
  expect((await access.accessOf(by("ann"))).courses_join).toEqual([inside!.id]);
  expect((await access.accessOf(by("tutor"))).cohorts_teach).toEqual([autumn]);
  await db.delete(courses);
  await db.delete(organisations);
});

/** A course of a teaching institution with one cohort, two streams and a student in each. */
async function university() {
  const db = await useDb();
  const { id: uni } = await createOrganisation(by("root"), "University", "education");
  await db.insert(members).values([["teacher", "instructor"], ["tutor", "student"], ["cas", "student"]].map(([userId, role]) => ({ organisationId: uni, userId: userId!, roles: [role as "student"] })));
  await db.update(courses).set({ organisationId: uni }).where(eq(courses.id, course));
  const monday = (await saveStream(by("teacher"), autumn, { name: "Monday", tutor: "tutor@example.com" })).id;
  const friday = (await saveStream(by("teacher"), autumn, { name: "Friday", tutor: "cas@example.com" })).id;
  return { db, uni, monday, friday, close: async () => { await db.delete(courses); await db.delete(organisations); } };
}

// @lat: [[tests#Tests#Cohorts#Tutor of a stream]]
it("shows a tutor the students of their own stream and nobody else's", async () => {
  const { db, uni, monday, friday, close } = await university();
  await addToClassList(by("teacher"), autumn, [{ ...person("ann"), streamId: monday }, { ...person("ben"), streamId: friday }]);
  for (const id of ["ann", "ben"]) {
    await joinAsListed(by(id), autumn);
    await db.insert(progress).values({ stepId: step, userId: id });
    const [work] = await db.insert(definitions).values({ name: id, document: {} as NodePenDocument, workspaceId: "ws", stepId: step, learnerId: id }).returning();
    await db.insert(runs).values({ kind: "solve", definitionId: work!.id, workspaceId: "ws", userId: id });
  }
  const seen = (id: string) => as(id, async (tx) => [
    (await tx.select({ id: enrolments.userId }).from(enrolments)).map((row) => row.id),
    (await tx.select({ id: progress.userId }).from(progress)).map((row) => row.id),
    (await tx.select({ id: definitions.learnerId }).from(definitions).where(access.visibleTo(tx, by(id).context.user!))).map((row) => row.id),
    (await tx.select({ id: runs.userId }).from(runs).where(access.runsOf(tx, by(id).context.user!))).map((row) => row.id),
    (await tx.select({ id: classList.email }).from(classList)).map((row) => row.id.split("@")[0]!),
    (await tx.select({ id: streams.name }).from(streams)).map((row) => row.id),
    (await tx.select({ id: cohorts.name }).from(cohorts)).map((row) => row.id),
  ].map((list) => list.sort().join()));
  expect(await seen("tutor")).toEqual(["ann", "ann", "ann", "ann", "ann", "Monday", "Autumn"]);
  expect(await seen("cas")).toEqual(["ben", "ben", "ben", "ben", "ben", "Friday", "Autumn"]);
  expect(await seen("teacher")).toEqual(["ann,ben", "ann,ben", "ann,ben", "ann,ben", "ann,ben", "Friday,Monday", "Autumn,Spring"]);
  // A student sees which stream they are in, and not who else is.
  expect(await seen("ann")).toEqual(["ann", "ann", "ann", "ann", "", "Monday", "Autumn"]);
  expect((await as("tutor", (tx) => tx.select({ id: users.id }).from(users))).map((row) => row.id).sort()).toEqual(["ann", "tutor"]);

  // Numbers are for the stream only.
  expect(await taughtClass(by("tutor"), course, { streamId: monday })).toEqual({ courseId: course, cohortId: autumn, streamId: monday });
  for (const group of [{}, { cohortId: autumn }, { streamId: friday }]) await expect(taughtClass(by("tutor"), course, group)).rejects.toThrow("not found");
  expect([...(await courseUse(course, { streamId: monday })).students.keys()]).toEqual(["ann"]);
  expect(await courseInsights(course, { streamId: monday })).toMatchObject({ students: 1, runs: 1 });
  expect(await cohortsOf(by("tutor"), course)).toMatchObject([{ id: autumn, canTeach: false, streams: [{ id: monday, name: "Monday" }] }]);

  // They look at every step like other staff, and change nothing.
  expect(await openStep(by("tutor"), step)).toMatchObject({ isEnrolled: false, isTaught: false, isStaff: true });
  await expect(cohortDetails(by("tutor"), autumn)).rejects.toThrow("not found");
  await expect(setStream(by("tutor"), autumn, "ben@example.com", monday)).rejects.toThrow("not found");
  await expect(addToClassList(by("tutor"), autumn, [person("cas")])).rejects.toThrow("not found");
  expect(await refusal(as("tutor", (tx) => tx.update(streams).set({ tutorId: "tutor" })))).toMatch(/permission denied/);

  // A new OpenFGA learns about streams from the database.
  await db.execute(sql`delete from fga_models`);
  delete (globalThis as { __fgaStore?: unknown }).__fgaStore;
  expect((await access.accessOf(by("tutor"))).streams_teach).toEqual([monday]);
  // Another tutor takes over, and the first one sees nothing from then on.
  await saveStream(by("teacher"), autumn, { name: "Monday", tutor: "cas@example.com" }, monday);
  expect((await seen("tutor"))[0]).toBe("");
  expect((await seen("cas"))[0]).toBe("ann,ben");
  // So does who leaves the organisation.
  await setMember(by("root"), uni, "cas", null);
  expect((await seen("cas"))[0]).toBe("");
  await close();
});

// @lat: [[tests#Tests#Cohorts#Streams of a cohort]]
it("gives each stream one tutor, and each student one stream", async () => {
  const { db, monday, friday, close } = await university();
  const save = (name: string, tutor: string, who = "teacher") => saveStream(by(who), autumn, { name, tutor: `${tutor}@example.com` });
  await expect(save("MONDAY", "tutor")).rejects.toThrow("with this name already");
  await expect(save("Tuesday", "ben")).rejects.toThrow("has to be a member");
  await expect(save("Tuesday", "nobody")).rejects.toThrow("has to be a member");
  await expect(save("Tuesday", "tutor", "tutor")).rejects.toThrow("not found");
  const streamsOf = async () => Object.fromEntries((await db.select().from(enrolments).where(eq(enrolments.cohortId, autumn))).map((row) => [row.userId, row.streamId]));

  // It is kept from the class list until they join, and changes with it after that.
  await addToClassList(by("teacher"), autumn, [{ ...person("ann"), streamId: monday }, person("ben")]);
  await joinAsListed(by("ann"), autumn);
  await joinAsListed(by("ben"), autumn);
  expect(await streamsOf()).toEqual({ ann: monday, ben: null });
  await setStream(by("teacher"), autumn, "ann@example.com", friday);
  // Adding someone again without a stream keeps the one they have.
  await addToClassList(by("teacher"), autumn, [person("ann"), { ...person("ben"), streamId: friday }]);
  expect(await streamsOf()).toEqual({ ann: friday, ben: friday });
  await setStream(by("teacher"), autumn, "ben@example.com", null);
  expect(await streamsOf()).toEqual({ ann: friday, ben: null });
  await expect(setStream(by("teacher"), spring, "ann@example.com", friday)).rejects.toThrow("not found");
  await expect(addToClassList(by("teacher"), spring, [{ ...person("ann"), streamId: friday }])).rejects.toThrow("not found");

  // Nobody is tutor and student of the same course.
  const { joinCode } = await setJoinLink(by("teacher"), autumn, true);
  await expect(joinByLink(by("tutor"), joinCode!)).rejects.toThrow("You are a tutor in this course");
  await db.insert(members).values({ organisationId: (await db.select().from(organisations))[0]!.id, userId: "ben", roles: ["student"] });
  await expect(save("Tuesday", "ben")).rejects.toThrow("takes this course");

  await deleteStream(by("teacher"), autumn, friday);
  expect(await streamsOf()).toEqual({ ann: null, ben: null });
  expect((await cohortDetails(by("teacher"), autumn)).streams).toEqual([{ id: monday, name: "Monday", tutor: "tutor@Example.com" }]);
  await close();
});

// @lat: [[tests#Tests#Cohorts#Only teaching institutions]]
it("offers streams in teaching institutions only, and lets only an admin of the app say which those are", async () => {
  const { db, uni, monday, friday, close } = await university();
  const stream = { name: "Tuesday", tutor: "tutor@example.com" };
  await db.insert(members).values({ organisationId: uni, userId: "ann", roles: ["owner"] });
  await expect(setOrganisationType(by("ann"), uni, "business")).rejects.toThrow("Only admins of the app");
  await expect(setOrganisationType(by("root"), uni, "business")).rejects.toThrow("Delete the streams");
  for (const id of [monday, friday]) await deleteStream(by("teacher"), autumn, id);
  await setOrganisationType(by("root"), uni, "business");
  expect(await cohortDetails(by("teacher"), autumn)).toMatchObject({ hasStreams: false });
  await expect(saveStream(by("teacher"), autumn, stream)).rejects.toThrow("Only teaching institutions");
  await setOrganisationType(by("root"), uni, "education");
  await saveStream(by("teacher"), autumn, stream);
  // A course that belongs to one person has none either.
  await db.update(courses).set({ organisationId: null });
  await expect(saveStream(by("teacher"), autumn, { ...stream, name: "Friday" })).rejects.toThrow("Only teaching institutions");
  expect(() => input.toOrganisationType("global")).toThrow("Unknown type");
  await close();
});

// @lat: [[tests#Tests#Cohorts#An institution that is switched off]]
it("closes the class list and the link while teaching institutions are off, and gives included runs on joining", async () => {
  const db = await useDb();
  const { id: uni } = await createOrganisation(by("root"), "University", "education");
  await db.insert(members).values({ organisationId: uni, userId: "teacher", roles: ["instructor"] });
  const [inside] = await db.insert(courses).values({ title: "Inside", instructorId: "teacher", organisationId: uni, isPublished: true, includedRuns: 20, hasCohorts: true }).returning();
  const { id } = await addCohort(by("teacher"), inside!.id, { name: "Autumn", startsAt: null, endsAt: null });
  await addToClassList(by("teacher"), id, [{ email: "ann@example.com", name: "", stream: "" }]);
  const { joinCode } = await setJoinLink(by("teacher"), id, true);

  vi.stubEnv("ORGANISATION_KINDS", "");
  expect(await waitingCohorts(by("ann"))).toEqual([]);
  await expect(joinAsListed(by("ann"), id)).rejects.toThrow("not found");
  await expect(joinByLink(by("ben"), joinCode!)).rejects.toThrow("doesn't work any more");
  await expect(cohortDetails(by("teacher"), id)).rejects.toThrow("not found");
  vi.unstubAllEnvs();

  await joinAsListed(by("ann"), id);
  await joinByLink(by("ben"), joinCode!);
  expect((await db.select({ runs: enrolments.includedRuns }).from(enrolments).where(eq(enrolments.courseId, inside!.id))).map((row) => row.runs)).toEqual([20, 20]);
});
