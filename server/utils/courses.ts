// Who may see and change which course, and the work of students on its steps.
import { and, asc, count, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type CohortDates, cohortState } from "#shared/cohorts";
import { compareResults, compareScripts } from "#shared/compare";
import { type CourseItem, HOLDS, type Kind, addedComponents, pathTo, stepState, usedComponents } from "#shared/courses";
import type { NodePenDocument } from "#shared/nodepen";
import type { SolveOutput } from "#shared/runs";
import { readFile, runPath } from "../compute/files";
import { templatesOf } from "../compute/store";
import { type Db, useDb } from "../db/index";
import { allowed, chapters, cohorts, streams, courses, definitions, enrolments, lessons, steps, runs, workspaces } from "../db/schema";
import type { User } from "./access";

/** Courses that the user may change, as OpenFGA says. Only inside `asUser`, which has its answer: anywhere else this is none. */
// @lat: [[courses#Courses#Who may do what]]
export const taughtBy = (_user?: User) => sql`${courses.id} in ${allowed("courses_edit")}`;
/** Courses that they may take, whether they have joined or not. */
export const openTo = () => sql`${courses.id} in ${allowed("courses_join")}`;

/** Courses with a cohort that they teach, or a stream that they tutor. They can look at everything in it, and try its steps. */
// @lat: [[cohorts#Cohorts#Who teaches one]]
export const assistedBy = () => sql`(${courses.id} in (select ${cohorts.courseId} from ${cohorts} where ${cohorts.id} in ${allowed("cohorts_teach")}) or ${tutoredBy()})`;

/** Courses with a stream that they tutor, which they can't take themselves. */
// @lat: [[cohorts#Cohorts#Streams]]
export const tutoredBy = () => sql`${courses.id} in (select ${cohorts.courseId} from ${cohorts} where ${cohorts.id} in (select ${streams.cohortId} from ${streams} where ${streams.id} in ${allowed("streams_teach")}))`;

/** A course that the user may change. */
export async function taughtCourse(event: H3Event, id: string) {
  const [course] = await asUser(event, (db) => db.select().from(courses).where(and(eq(courses.id, id), taughtBy(requireUser(event)))));
  if (!course) throw notFound("Course");
  return course;
}

/** A step that the user may change, with whose course it is in. */
export async function taughtStep(event: H3Event, id: string) {
  const [row] = await asUser(event, (db) => db.select({ step: steps, instructorId: courses.instructorId, organisationId: courses.organisationId }).from(steps)
    .innerJoin(lessons, eq(lessons.id, steps.lessonId)).innerJoin(courses, eq(courses.id, lessons.courseId))
    .where(and(eq(steps.id, id), taughtBy(requireUser(event)))));
  if (!row) throw notFound("Step");
  return { ...row.step, instructorId: row.instructorId, organisationId: row.organisationId };
}

/** A step that the user may open: in a published course that they joined, once their cohort has started, or in one that they teach. */
// @lat: [[courses#Courses#Joining]]
export async function openStep(event: H3Event, id: string) {
  const user = requireUser(event);
  const [row] = await asUser(event, (db) => db.select({
    step: steps, courseId: courses.id, course: courses.title, courseInstructorId: courses.instructorId, dailyRuns: courses.dailyRuns, includedRuns: enrolments.includedRuns, organisationId: courses.organisationId, isPublished: courses.isPublished,
    isTaught: sql<boolean>`${taughtBy(user)}`, isEnrolled: sql<boolean>`${enrolments.userId} is not null and ${openTo()}`, isAssisted: sql<boolean>`${assistedBy()}`,
    cohort: { name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt },
  }).from(steps).innerJoin(lessons, eq(lessons.id, steps.lessonId)).innerJoin(courses, eq(courses.id, lessons.courseId))
    .leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id))).leftJoin(cohorts, eq(cohorts.id, enrolments.cohortId)).where(eq(steps.id, id)));
  const isStaff = !!row && (row.isTaught || row.isAssisted);
  if (!row || !(row.isPublished || isStaff)) throw notFound("Step");
  const { isEnrolled, cohort } = row;
  if (!isStaff && !isEnrolled) throw forbidden("Join the course to open its steps");
  if (!isStaff && cohort && cohortState(cohort) === "upcoming") throw forbidden(`${cohort.name} hasn't started yet`);
  return {
    ...row.step, courseId: row.courseId, course: row.course, organisationId: row.organisationId, isTaught: row.isTaught, isEnrolled,
    /** They can change the course or teach a cohort of it. */
    isStaff,
    /** Only for students: whoever teaches the course can also change the limit. */
    dailyRuns: isEnrolled && !row.isTaught ? row.dailyRuns : null,
    /** The runs that they got with the course, also only for students, and who pays for those. */
    includedRuns: isEnrolled && !row.isTaught ? row.includedRuns : null,
    courseInstructorId: row.courseInstructorId,
    /** The student's, unless they teach here as well. */
    cohort: isEnrolled && !isStaff ? cohort : null,
  };
}

/** Refuses a run for a cohort that is over, because someone pays for each. */
// @lat: [[cohorts#Cohorts#Dates]]
export function checkCohortRuns(cohort: ({ name: string } & CohortDates) | null) {
  if (cohort && cohortState(cohort) === "ended") throw forbidden(`${cohort.name} has ended. You can still look at your work, but not run it`);
}

/** What is in a course, in its order. `states` are of the user who looks. */
export async function courseTree(db: Db, courseId: string, states: { stepId: string; completedAt: Date | null }[] = []): Promise<CourseItem[]> {
  const ofCourse = await db.select().from(lessons).where(eq(lessons.courseId, courseId)).orderBy(asc(lessons.position), asc(lessons.createdAt));
  const groups = await db.select().from(chapters).where(eq(chapters.courseId, courseId)).orderBy(asc(chapters.position), asc(chapters.createdAt));
  const all = await db.select({ id: steps.id, title: steps.title, lessonId: steps.lessonId, hasEditor: sql<boolean>`${steps.definitionId} is not null` }).from(steps)
    .innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(eq(lessons.courseId, courseId)).orderBy(asc(steps.position), asc(steps.createdAt));
  const toLesson = ({ id, title }: { id: string; title: string }): CourseItem => ({
    id, title, kind: "lesson",
    items: all.filter((step) => step.lessonId === id).map((step) => ({ id: step.id, title: step.title, kind: "step", items: [], hasEditor: step.hasEditor, state: stepState(states.find((state) => state.stepId === step.id)) })),
  });
  return [
    ...groups.map(({ id, title, position }) => ({ position, item: { id, title, kind: "chapter" as const, items: ofCourse.filter((lesson) => lesson.chapterId === id).map(toLesson) } })),
    ...ofCourse.filter((lesson) => !lesson.chapterId).map((lesson) => ({ position: lesson.position, item: toLesson(lesson) })),
  ].sort((a, b) => a.position - b.position).map(({ item }) => item);
}

const changedElsewhere = () => createError({ statusCode: 409, statusMessage: "The course was changed somewhere else" });
type Order = { id: string; items: Order[] };

/** Stores the order of a course, and what is in what. `order` has every chapter, lesson and step once. */
// @lat: [[courses#Courses#Chapters, lessons and steps]]
export async function saveOrder(db: Db, courseId: string, order: Order[]) {
  const kinds = new Map<string, Kind>();
  const note = (items: CourseItem[]) => items.forEach((item) => { kinds.set(item.id, item.kind); note(item.items); });
  note(await courseTree(db, courseId));
  const place = async (items: Order[], parent?: { id: string; kind: Kind }) => {
    for (const [position, { id, items: inside }] of items.entries()) {
      const kind = kinds.get(id);
      // Each one once: after this it isn't there any more.
      if (!kind || !kinds.delete(id)) throw changedElsewhere();
      if (!HOLDS[parent?.kind ?? "course"].includes(kind)) throw invalid(`A ${kind} can't be there`);
      if (kind === "chapter") await db.update(chapters).set({ position }).where(eq(chapters.id, id));
      else if (kind === "lesson") await db.update(lessons).set({ position, chapterId: parent?.id ?? null }).where(eq(lessons.id, id));
      else await db.update(steps).set({ position, lessonId: parent!.id }).where(eq(steps.id, id));
      await place(inside, { id, kind });
    }
  };
  await place(order);
  if (kinds.size) throw changedElsewhere();
  await db.update(courses).set({ updatedAt: new Date() }).where(eq(courses.id, courseId));
}

/** Something in a course, with the whole. Call `taughtCourse` first. */
export async function taughtItem(event: H3Event, courseId: string, id: string) {
  const tree = await asUser(event, (db) => courseTree(db, courseId));
  const item = pathTo(tree, id).at(-1);
  if (!item) throw notFound("Item");
  return { item, tree };
}

// ---- The daily limit ---------------------------------------------------------------------------------------

/** How many runs a student started in a course today, in UTC. One that never got as far as starting doesn't count. */
// @lat: [[courses#Courses#Runs per day]]
export async function runsToday(db: Db, courseId: string, userId: string) {
  const [row] = await db.select({ used: count() }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
    .innerJoin(steps, eq(steps.id, definitions.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId))
    .where(and(eq(lessons.courseId, courseId), eq(runs.userId, userId), startedToday));
  return row!.used;
}
/** All runs that a user started today, and those in each course where they have a limit. */
export async function usageToday(db: Db, user: User) {
  const taken = await db.select({ id: courses.id, title: courses.title, limit: courses.dailyRuns, included: enrolments.includedRuns }).from(enrolments).innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(eq(enrolments.userId, user.id), openTo(), sql`not ${taughtBy(user)}`)).orderBy(asc(courses.title));
  const ran = await db.select({ courseId: lessons.courseId, used: count() }).from(runs).leftJoin(definitions, eq(definitions.id, runs.definitionId))
    .leftJoin(steps, and(eq(steps.id, definitions.stepId), eq(definitions.learnerId, user.id))).leftJoin(lessons, eq(lessons.id, steps.lessonId))
    .where(and(eq(runs.userId, user.id), startedToday)).groupBy(lessons.courseId);
  const withRuns = taken.filter((course) => course.included !== null).map((course) => course.id);
  const came = withRuns.length ? await includedIn(db, withRuns, user.id) : [];
  return {
    total: ran.reduce((sum, row) => sum + row.used, 0),
    courses: taken.map((course) => ({ ...course, used: ran.find((row) => row.courseId === course.id)?.used ?? 0, includedUsed: came.find((row) => row.courseId === course.id)?.used ?? 0 })),
  };
}
export const startedToday = sql`(${runs.createdAt} >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' and not (${runs.status} = 'failed' and ${runs.workflowRunId} is null))`;
export const nextDay = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));

/** Refuses a run over the limit. In the transaction that adds the run, so that two at once can't both be the last. */
export async function checkDailyRuns(db: Db, courseId: string, userId: string, limit: number) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${courseId + userId}, 0))`);
  if ((await runsToday(db, courseId, userId)) >= limit) throw createError({ statusCode: 429, statusMessage: `You have used your ${limit} ${limit === 1 ? "run" : "runs"} in this course for today` });
}

// ---- Runs that come with the course -------------------------------------------------------------------------

/** One that never got as far as starting doesn't count. */
export const isIncluded = sql`(${runs.payerId} is not null and not (${runs.status} = 'failed' and ${runs.workflowRunId} is null))`;
const includedIn = (db: Db, courseIds: string[], userId: string) => db.select({ courseId: lessons.courseId, used: count() }).from(runs)
  .innerJoin(definitions, eq(definitions.id, runs.definitionId)).innerJoin(steps, eq(steps.id, definitions.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId))
  .where(and(inArray(lessons.courseId, courseIds), eq(runs.userId, userId), isIncluded)).groupBy(lessons.courseId);
/** How many of a course's included runs a student has used, ever. */
export const usedIncluded = async (db: Db, courseId: string, userId: string) => (await includedIn(db, [courseId], userId))[0]?.used ?? 0;

/**
 * Who pays for a student's next run if it isn't the student: the instructor, while there are included runs left. Call it
 * after `checkDailyRuns`, whose lock also keeps two runs at once from both being the last included one.
 */
// @lat: [[courses#Courses#Who pays for runs]]
export async function payerOf(db: Db, step: { courseId: string; courseInstructorId: string; includedRuns: number | null }, userId: string) {
  if (step.includedRuns === null || (await usedIncluded(db, step.courseId, userId)) >= step.includedRuns) return null;
  return step.courseInstructorId;
}

/** Students' work follows its step to another workspace, because its components and plugins are there. */
export const moveWork = (db: Db, of: SQL, workspaceId: string) =>
  db.update(definitions).set({ workspaceId }).where(inArray(definitions.stepId, db.select({ id: steps.id }).from(steps).where(of)));

/** The steps that use a definition, also those of courses that the user can't see, for a definition that they may change. */
export async function usesOf(event: H3Event, definitionId: string) {
  const mine = (await accessOf(event)).courses_edit;
  const rows = await (await useDb()).select({ title: steps.title, isStart: sql<boolean>`${steps.definitionId} is not distinct from ${definitionId}::uuid`, courseId: lessons.courseId }).from(steps)
    .innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(or(eq(steps.definitionId, definitionId), eq(steps.solutionId, definitionId)));
  if (rows.some((row) => !mine.includes(row.courseId))) throw createError({ statusCode: 409, statusMessage: "Someone else's course uses this definition" });
  return rows;
}

// ---- As the server itself --------------------------------------------------------------------------------
// A student may use the instructor's starting definition and workspace through a step, but not read either as such.
// So these don't check who asks: call `openStep` or `taughtStep` first.

const startOf = async (stepId: string) => {
  const db = await useDb();
  const [row] = await db.select({ step: steps, start: definitions, workspace: workspaces }).from(steps)
    .innerJoin(definitions, eq(definitions.id, steps.definitionId)).innerJoin(workspaces, eq(workspaces.id, definitions.workspaceId)).where(eq(steps.id, stepId));
  return row ?? null;
};

const finishedOf = async (solutionId: string | null) =>
  (solutionId ? await (await useDb()).select({ document: definitions.document }).from(definitions).where(eq(definitions.id, solutionId)) : [])[0]?.document;

/** The nodes that students got, which tells what they added themselves. */
export const startNodes = async (stepId: string) => Object.keys((await startDocument(stepId))?.nodes ?? {});

/** Every component of the workspace that a step's editor runs in, for who makes its instructions. */
export async function workshopTemplates(stepId: string) {
  const row = await startOf(stepId);
  return row ? templatesOf(row.workspace) : [];
}

/**
 * Work on a step against its finished version. When the starting script gives all the outputs already, as when only a
 * panel is left to add, they say nothing about the work, so then they don't count.
 */
async function compareWork(stepId: string, work: NodePenDocument) {
  const row = await startOf(stepId);
  const finished = row && await finishedOf(row.step.solutionId);
  const found = finished && compareScripts(work, finished, templatesOf(row.workspace));
  if (!found) return null;
  const isAll = ({ outputs }: typeof found.match) => outputs.placed === outputs.total;
  if (isAll(found.match) && isAll(compareScripts(row.start.document, finished)!.match)) found.match.outputs = { placed: 0, total: 0 };
  return found;
}

/** How far work on a step is. Only numbers: what is missing would give the finished version away. */
// @lat: [[courses#Courses#Parts to go]]
export const matchOf = async (stepId: string, work: NodePenDocument) => (await compareWork(stepId, work))?.match ?? null;

/** What differs from the finished version, in words. That is the answer, so call `taughtStep` first. */
export const differencesOf = compareWork;

/** What the last run gave, if nothing changed since. */
async function lastOutput(definitionId: string) {
  const db = await useDb();
  const [run] = await db.select({ id: runs.id, workspaceId: runs.workspaceId, script: runs.document }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId))
    .where(and(eq(runs.definitionId, definitionId), eq(runs.status, "succeeded"), runs.hasOutput, eq(runs.revision, definitions.revision))).orderBy(desc(runs.createdAt)).limit(1);
  const file = run?.script && await readFile(runPath(run, "output.json"));
  return file ? { script: run!.script!, output: JSON.parse(file.toString()) as SolveOutput } : null;
}

/**
 * What the last runs of some work and of the finished version say about each output. It starts no run itself, because
 * that costs something: `needs` is whose run is missing. Null without a finished version.
 */
// @lat: [[courses#Courses#Comparing scripts#Results]]
export async function resultsOf(stepId: string, workId: string) {
  const [step] = await (await useDb()).select({ solutionId: steps.solutionId }).from(steps).where(eq(steps.id, stepId));
  if (!step?.solutionId) return null;
  const [work, finished] = await Promise.all([lastOutput(workId), lastOutput(step.solutionId)]);
  if (!work || !finished) return { needs: finished ? "work" as const : "finished" as const, results: null };
  return { needs: null, results: compareResults(work, finished) };
}

/** The document that a step starts from, or null when it has no editor. */
export const startDocument = async (stepId: string) => (await startOf(stepId))?.start.document ?? null;

/**
 * The components that the editor of a step offers: those in the instructor's starting definition, finished version and
 * instructions, as they are now. All of the workspace's while both scripts are empty. `work` is what a student made, whose nodes need
 * their component too.
 */
// @lat: [[courses#Courses#The editor of a step]]
export async function stepTemplates(stepId: string, work?: NodePenDocument) {
  const row = await startOf(stepId);
  if (!row) return [];
  const all = templatesOf(row.workspace);
  const used = usedComponents(row.start.document, await finishedOf(row.step.solutionId));
  if (!used.size) return all;
  for (const guid of addedComponents(row.step.instructions)) used.add(guid);
  const own = work ? usedComponents(work) : used;
  return all.filter(({ guid }) => used.has(guid) || own.has(guid));
}

/** The user's copy of a step's starting definition, made the first time. Null when the step has no editor. */
// @lat: [[courses#Courses#Work]]
export async function startWork(stepId: string, learnerId: string) {
  const row = await startOf(stepId);
  if (!row) return null;
  const db = await useDb();
  const id = crypto.randomUUID();
  const name = row.step.title;
  const document = { ...row.start.document, id, meta: { ...row.start.document.meta, name } };
  await db.insert(definitions).values({ id, name, document, workspaceId: row.start.workspaceId, stepId, learnerId }).onConflictDoNothing();
  const [work] = await db.select({ id: definitions.id }).from(definitions).where(and(eq(definitions.stepId, stepId), eq(definitions.learnerId, learnerId)));
  return work!.id;
}

/** The files of all work on these steps. The rows go with their step, but files don't. */
export async function workFiles(stepIds: string[]) {
  if (!stepIds.length) return [];
  const db = await useDb();
  const rows = await db.select({ id: runs.id, workspaceId: runs.workspaceId }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId)).where(inArray(definitions.stepId, stepIds));
  return rows.flatMap((run) => [runPath(run, "output.json"), runPath(run, "definition.ghx")]);
}
