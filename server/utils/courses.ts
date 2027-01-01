// Who may see and change which course, and the work of students on its lessons.
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { usedComponents } from "#shared/courses";
import type { NodePenDocument } from "#shared/nodepen";
import { canLearn, canTeach, isAdminRole } from "#shared/roles";
import { runPath } from "../compute/files";
import { templatesOf } from "../compute/store";
import { type Db, useDb } from "../db/index";
import { courses, definitions, enrolments, lessons, runs, workspaces } from "../db/schema";
import type { User } from "./access";

/** Courses that the user may change: an instructor their own, and an admin all. */
// @lat: [[courses#Courses#Who may do what]]
export const taughtBy = (user: User) => (isAdminRole(user.roles) ? sql`true` : canTeach(user.roles) ? eq(courses.instructorId, user.id) : sql`false`);

export const forbidden = (message: string) => createError({ statusCode: 403, statusMessage: message });

/** A course that the user may change. */
export async function taughtCourse(event: H3Event, id: string) {
  const [course] = await asUser(event, (db) => db.select().from(courses).where(and(eq(courses.id, id), taughtBy(requireUser(event)))));
  if (!course) throw notFound("Course");
  return course;
}

/** A lesson that the user may change, with whose course it is in. */
export async function taughtLesson(event: H3Event, id: string) {
  const [row] = await asUser(event, (db) => db.select({ lesson: lessons, instructorId: courses.instructorId }).from(lessons).innerJoin(courses, eq(courses.id, lessons.courseId))
    .where(and(eq(lessons.id, id), taughtBy(requireUser(event)))));
  if (!row) throw notFound("Lesson");
  return { ...row.lesson, instructorId: row.instructorId };
}

/** A lesson that the user may open: in a published course that they joined, or in one that they teach. */
// @lat: [[courses#Courses#Joining]]
export async function openLesson(event: H3Event, id: string) {
  const user = requireUser(event);
  const [row] = await asUser(event, (db) => db.select({
    lesson: lessons, course: courses.title, isPublished: courses.isPublished,
    isTaught: sql<boolean>`${taughtBy(user)}`, isEnrolled: sql<boolean>`${enrolments.userId} is not null`,
  }).from(lessons).innerJoin(courses, eq(courses.id, lessons.courseId))
    .leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id))).where(eq(lessons.id, id)));
  if (!row || !(row.isPublished || row.isTaught)) throw notFound("Lesson");
  const isEnrolled = row.isEnrolled && row.isPublished && canLearn(user.roles);
  if (!row.isTaught && !isEnrolled) throw forbidden("Join the course to open its lessons");
  return { ...row.lesson, course: row.course, isTaught: row.isTaught, isEnrolled };
}

/** Lessons in the order of the course. */
export const lessonsOf = (db: Db, courseId: string) => db.select({ id: lessons.id, title: lessons.title, hasEditor: sql<boolean>`${lessons.definitionId} is not null` })
  .from(lessons).where(eq(lessons.courseId, courseId)).orderBy(asc(lessons.position), asc(lessons.createdAt));

/** Students' work follows its lesson to another workspace, because its components and plugins are there. */
export const moveWork = (db: Db, of: SQL, workspaceId: string) =>
  db.update(definitions).set({ workspaceId }).where(inArray(definitions.lessonId, db.select({ id: lessons.id }).from(lessons).where(of)));

// ---- As the server itself --------------------------------------------------------------------------------
// A student may use the instructor's starting definition and workspace through a lesson, but not read either as such.
// So these don't check who asks: call `openLesson` or `taughtLesson` first.

const startOf = async (lessonId: string) => {
  const db = await useDb();
  const [row] = await db.select({ lesson: lessons, start: definitions, workspace: workspaces }).from(lessons)
    .innerJoin(definitions, eq(definitions.id, lessons.definitionId)).innerJoin(workspaces, eq(workspaces.id, definitions.workspaceId)).where(eq(lessons.id, lessonId));
  return row ?? null;
};

/** The document that a lesson starts from, or null when it has no editor. */
export const startDocument = async (lessonId: string) => (await startOf(lessonId))?.start.document ?? null;

/**
 * The components that the editor of a lesson offers: those in the instructor's starting definition and finished
 * version, as they are now. All of the workspace's while both are empty. `work` is what a student made, whose nodes need
 * their component too.
 */
// @lat: [[courses#Courses#The editor of a lesson]]
export async function lessonTemplates(lessonId: string, work?: NodePenDocument) {
  const row = await startOf(lessonId);
  if (!row) return [];
  const all = templatesOf(row.workspace);
  const [solution] = row.lesson.solutionId ? await (await useDb()).select({ document: definitions.document }).from(definitions).where(eq(definitions.id, row.lesson.solutionId)) : [];
  const used = usedComponents(row.start.document, solution?.document);
  if (!used.size) return all;
  const own = work ? usedComponents(work) : used;
  return all.filter(({ guid }) => used.has(guid) || own.has(guid));
}

/** The user's copy of a lesson's starting definition, made the first time. Null when the lesson has no editor. */
// @lat: [[courses#Courses#Work]]
export async function startWork(lessonId: string, learnerId: string) {
  const row = await startOf(lessonId);
  if (!row) return null;
  const db = await useDb();
  const id = crypto.randomUUID();
  const name = row.lesson.title;
  const document = { ...row.start.document, id, meta: { ...row.start.document.meta, name } };
  await db.insert(definitions).values({ id, name, document, workspaceId: row.start.workspaceId, lessonId, learnerId }).onConflictDoNothing();
  const [work] = await db.select({ id: definitions.id }).from(definitions).where(and(eq(definitions.lessonId, lessonId), eq(definitions.learnerId, learnerId)));
  return work!.id;
}

/** The files of all work on these lessons. The rows go with their lesson, but files don't. */
export async function workFiles(lessonIds: string[]) {
  if (!lessonIds.length) return [];
  const db = await useDb();
  const rows = await db.select({ id: runs.id, workspaceId: runs.workspaceId }).from(runs).innerJoin(definitions, eq(definitions.id, runs.definitionId)).where(inArray(definitions.lessonId, lessonIds));
  return rows.flatMap((run) => [runPath(run, "output.json"), runPath(run, "definition.ghx")]);
}
