import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { stepState } from "#shared/courses";

/** Who takes a course, how far they are and what they used in it, for its instructor. With `?cohortId=` or `?streamId=` only those in it. */
// @lat: [[courses#Courses#Progress]]
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const { courseId: id, ...group } = await taughtClass(event, uuidParam(event), getQuery(event));
  const spent = await courseUse(id, group);
  const { users, enrolments, cohorts, streams, classList, lessons, steps, progress, definitions, presence } = tables;
  return asUser(event, async (db) => {
    const ofCourse = db.select({ id: steps.id }).from(steps).innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(eq(lessons.courseId, id));
    const students = await db.select({ id: users.id, email: users.email, name: classList.name, cohort: cohorts.name, stream: streams.name, joinedAt: enrolments.createdAt, includedRuns: enrolments.includedRuns }).from(enrolments).innerJoin(users, eq(users.id, enrolments.userId))
      .leftJoin(cohorts, eq(cohorts.id, enrolments.cohortId)).leftJoin(streams, eq(streams.id, enrolments.streamId)).leftJoin(classList, and(eq(classList.cohortId, enrolments.cohortId), eq(classList.email, sql`lower(${users.email})`)))
      .where(and(eq(enrolments.courseId, id), ofClass(group))).orderBy(asc(sql`coalesce(nullif(${classList.name}, ''), ${users.email})`));
    const marks = await db.select().from(progress).where(inArray(progress.stepId, ofCourse));
    // An admin sees progress, but work only in workspaces of their own.
    const work = await db.select({ id: definitions.id, stepId: definitions.stepId, learnerId: definitions.learnerId, updatedAt: definitions.updatedAt }).from(definitions)
      .where(and(inArray(definitions.stepId, ofCourse), isNotNull(definitions.learnerId), visibleTo(db, user)));
    const here = await db.select({ definitionId: presence.definitionId, userId: presence.userId }).from(presence).where(isPresent);
    return students.map((student) => {
      const mine = marks.filter((mark) => mark.userId === student.id);
      const made = work.filter((item) => item.learnerId === student.id);
      return {
        ...student,
        use: spent.students.get(student.id) ?? noUse,
        lastActiveAt: lastOf(student.joinedAt, ...mine.flatMap((mark) => [mark.startedAt, mark.completedAt, mark.activeAt]), ...made.map((item) => item.updatedAt)),
        steps: mine.map((mark) => ({ id: mark.stepId, state: stepState(mark), definitionId: made.find((item) => item.stepId === mark.stepId)?.id ?? null })),
        /** The steps that they have open now. */
        openSteps: made.filter((item) => here.some((row) => row.definitionId === item.id && row.userId === student.id)).map((item) => item.stepId),
      };
    });
  });
});
