import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { lessonState } from "#shared/courses";

/** Who takes a course and how far they are, for its instructor. */
// @lat: [[courses#Courses#Progress]]
export default defineEventHandler(async (event) => {
  const { id } = await taughtCourse(event, uuidParam(event));
  const { users, enrolments, lessons, progress, definitions } = tables;
  return asUser(event, async (db) => {
    const ofCourse = db.select({ id: lessons.id }).from(lessons).where(eq(lessons.courseId, id));
    const students = await db.select({ id: users.id, email: users.email, joinedAt: enrolments.createdAt }).from(enrolments).innerJoin(users, eq(users.id, enrolments.userId)).where(eq(enrolments.courseId, id)).orderBy(asc(users.email));
    const steps = await db.select().from(progress).where(inArray(progress.lessonId, ofCourse));
    // An admin sees progress, but work only in workspaces of their own.
    const work = await db.select({ id: definitions.id, lessonId: definitions.lessonId, learnerId: definitions.learnerId, updatedAt: definitions.updatedAt }).from(definitions)
      .where(and(inArray(definitions.lessonId, ofCourse), isNotNull(definitions.learnerId), visibleTo(db, requireUser(event))));
    return students.map((student) => {
      const mine = steps.filter((step) => step.userId === student.id);
      const made = work.filter((item) => item.learnerId === student.id);
      const times = [student.joinedAt, ...mine.flatMap((step) => [step.startedAt, step.completedAt]), ...made.map((item) => item.updatedAt)];
      return {
        ...student,
        lastActiveAt: new Date(Math.max(...times.map((time) => time?.getTime() ?? 0))),
        lessons: mine.map((step) => ({ id: step.lessonId, state: lessonState(step), definitionId: made.find((item) => item.lessonId === step.lessonId)?.id ?? null })),
      };
    });
  });
});
