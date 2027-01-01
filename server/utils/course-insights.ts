// What an instructor can learn from how students do. Everything is about the students who joined: trying a step as its
// instructor doesn't count.
import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { isQuiet, lessonsIn, nextStep, stepState, stepsIn } from "#shared/courses";
import { computeTarget } from "../compute/target";
import { type Db, useDb } from "../db/index";
import { definitions, enrolments, lessons, progress, runs, sandboxes, steps } from "../db/schema";
import { courseTree, isIncluded, startedToday } from "./courses";

/** The page reports every half minute, so more than this at once isn't right. */
const MOST_SECONDS = 60;

/**
 * Counts `seconds` of work on a step until it is done. Never more than what passed since the last report, so two tabs
 * or a page that reports too much don't count double.
 */
// @lat: [[courses#Courses#Active time]]
export const addActiveTime = (db: Db, stepId: string, userId: string, seconds: number) => db.update(progress).set({
  activeSeconds: sql`${progress.activeSeconds} + case when ${progress.completedAt} is null
    then round(least(${Math.min(seconds, MOST_SECONDS)}::numeric, extract(epoch from now() - coalesce(${progress.activeAt}, ${progress.startedAt}))))::int else 0 end`,
  activeAt: sql`now()`,
}).where(and(eq(progress.stepId, stepId), eq(progress.userId, userId)));

/** When a student last did anything in a course. */
export const lastOf = (...times: (Date | null | undefined)[]) => new Date(Math.max(...times.map((time) => time?.getTime() ?? 0)));

/** Some of a course's students: those in a cohort, or in one stream of it. All of them without either. */
export type Class = { cohortId?: string; streamId?: string };
export const ofClass = ({ cohortId, streamId }: Class) => and(cohortId ? eq(enrolments.cohortId, cohortId) : undefined, streamId ? eq(enrolments.streamId, streamId) : undefined);
const sumOf = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);
/** Null without anything to take the average of. */
const averageOf = (numbers: number[]) => (numbers.length ? Math.round(sumOf(numbers) / numbers.length) : null);

export const noUse = { runs: 0, failedRuns: 0, runsToday: 0, includedRuns: 0, computeMs: 0, vercelUsd: 0, rhinoUsd: 0, includedUsd: 0 };

/**
 * What students ran in a course, and what that cost them, or the instructor for runs that come with it. Only their work here: what they do elsewhere is not for its
 * instructor. With a `group` only those students. Reads as the server itself, so call `taughtClass` first.
 */
// @lat: [[courses#Courses#Insights]]
export async function courseUse(courseId: string, group: Class = {}) {
  const db = await useDb();
  const isVercel = computeTarget() === "vercel";
  const inCourse = and(eq(lessons.id, steps.lessonId), eq(lessons.courseId, courseId));
  const isStudent = and(eq(enrolments.courseId, courseId), ofClass(group), eq(enrolments.userId, definitions.learnerId));
  const number = (value: unknown) => sql`coalesce(${value}, 0)`.mapWith(Number);
  const [ran, spent] = await Promise.all([
    db.select({
      stepId: steps.id, userId: enrolments.userId, runs: count(),
      failedRuns: number(sql`count(*) filter (where ${runs.status} = 'failed')`),
      runsToday: number(sql`count(*) filter (where ${startedToday})`),
      includedRuns: number(sql`count(*) filter (where ${isIncluded})`),
      localMs: number(sql`sum((${runs.timings}->>'totalMs')::numeric)`),
    }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId)).innerJoin(steps, eq(steps.id, definitions.stepId)).innerJoin(lessons, inCourse).innerJoin(enrolments, isStudent)
      .groupBy(steps.id, enrolments.userId),
    // A build that a run needed has nobody on it, and isn't the student's use.
    db.select({ userId: enrolments.userId, computeMs: number(sql`sum(${sandboxes.durationMs})`), vercelUsd: number(sql`sum(${sandboxes.vercelUsd})`), rhinoUsd: number(sql`sum(${sandboxes.rhinoUsd})`), includedUsd: number(sql`sum(${sandboxes.vercelUsd} + ${sandboxes.rhinoUsd}) filter (where ${runs.payerId} is not null)`) })
      .from(sandboxes).innerJoin(runs, eq(runs.id, sandboxes.runId)).innerJoin(definitions, and(eq(definitions.id, runs.definitionId), isNotNull(sandboxes.userId)))
      .innerJoin(steps, eq(steps.id, definitions.stepId)).innerJoin(lessons, inCourse).innerJoin(enrolments, isStudent).groupBy(enrolments.userId),
  ]);
  const students = new Map([...new Set(ran.map((row) => row.userId))].map((id) => {
    const mine = ran.filter((row) => row.userId === id);
    const cost = spent.find((row) => row.userId === id);
    return [id, {
      runs: sumOf(mine.map((row) => row.runs)), failedRuns: sumOf(mine.map((row) => row.failedRuns)), runsToday: sumOf(mine.map((row) => row.runsToday)), includedRuns: sumOf(mine.map((row) => row.includedRuns)),
      computeMs: isVercel ? (cost?.computeMs ?? 0) : sumOf(mine.map((row) => row.localMs)), vercelUsd: cost?.vercelUsd ?? 0, rhinoUsd: cost?.rhinoUsd ?? 0, includedUsd: cost?.includedUsd ?? 0,
    }];
  }));
  return { ran, students, source: isVercel ? ("vercel" as const) : ("local" as const) };
}

/** Numbers about a course and its parts, or about a cohort or stream in it. Call `taughtClass` first. */
export async function courseInsights(courseId: string, group: Class = {}) {
  const db = await useDb();
  const [tree, students, marks, work, use] = await Promise.all([
    courseTree(db, courseId),
    db.select({ id: enrolments.userId, joinedAt: enrolments.createdAt }).from(enrolments).where(and(eq(enrolments.courseId, courseId), ofClass(group))),
    db.select({ mark: progress }).from(progress).innerJoin(steps, eq(steps.id, progress.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId))
      .innerJoin(enrolments, and(eq(enrolments.courseId, courseId), ofClass(group), eq(enrolments.userId, progress.userId))).where(eq(lessons.courseId, courseId)),
    db.select({ learnerId: definitions.learnerId, updatedAt: definitions.updatedAt }).from(definitions).innerJoin(steps, eq(steps.id, definitions.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(eq(lessons.courseId, courseId)),
    courseUse(courseId, group),
  ]);
  const all = stepsIn(tree);
  const people = students.map(({ id, joinedAt }) => {
    const mine = new Map(marks.filter(({ mark }) => mark.userId === id).map(({ mark }) => [mark.stepId, mark]));
    const next = nextStep(all.map((step) => ({ id: step.id, state: stepState(mine.get(step.id)) })));
    const last = lastOf(joinedAt, ...[...mine.values()].flatMap((mark) => [mark.startedAt, mark.completedAt, mark.activeAt]), ...work.filter((item) => item.learnerId === id).map((item) => item.updatedAt));
    return { mine, isFinished: next?.state === "done", isQuiet: isQuiet(last), nextId: next?.id };
  });
  /** About some steps together: a student is done once all of them are. */
  const about = (ids: string[]) => {
    const started = people.filter((person) => ids.some((id) => person.mine.has(id)));
    const done = started.filter((person) => ids.every((id) => person.mine.get(id)?.completedAt));
    const ran = use.ran.filter((row) => ids.includes(row.stepId));
    return {
      started: started.length,
      done: done.length,
      /** Of who is done. No time at all means it was marked as done without working on it. */
      times: done.map((person) => sumOf(ids.map((id) => person.mine.get(id)!.activeSeconds))).filter((seconds) => seconds > 0),
      runs: sumOf(ran.map((row) => row.runs)),
      failedRuns: sumOf(ran.map((row) => row.failedRuns)),
      /** Quiet students who would go on here. */
      stopped: people.filter((person) => person.isQuiet && !person.isFinished && person.nextId && ids.includes(person.nextId)).length,
    };
  };
  const show = ({ times, ...rest }: ReturnType<typeof about>) => ({ ...rest, averageSeconds: averageOf(times) });
  const parts = lessonsIn(tree).map((lesson) => ({ lesson, ...about(lesson.items.map((step) => step.id)) }));
  const used = [...use.students.values()];
  return {
    students: people.length,
    finished: people.filter((person) => person.isFinished).length,
    active: people.filter((person) => !person.isQuiet).length,
    averageLessonSeconds: averageOf(parts.flatMap((part) => part.times)),
    runs: sumOf(used.map((item) => item.runs)),
    failedRuns: sumOf(used.map((item) => item.failedRuns)),
    source: use.source,
    computeMs: sumOf(used.map((item) => item.computeMs)),
    spend: { vercelUsd: sumOf(used.map((item) => item.vercelUsd)), rhinoUsd: sumOf(used.map((item) => item.rhinoUsd)) },
    /** The part of that for runs that came with the course. */
    includedUsd: sumOf(used.map((item) => item.includedUsd)),
    lessons: parts.map(({ lesson, ...part }) => ({ id: lesson.id, title: lesson.title, ...show(part), steps: lesson.items.map(({ id, title }) => ({ id, title, ...show(about([id])) })) })),
  };
}
