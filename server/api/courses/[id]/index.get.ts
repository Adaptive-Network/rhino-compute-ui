import { and, eq, sql } from "drizzle-orm";

/** A course with what is in it, and how far the user is. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const id = uuidParam(event);
  const { courses, organisations, lessons, steps, enrolments, cohorts, streams, progress } = tables;
  return asUser(event, async (db) => {
    const [course] = await db.select({
      id: courses.id, title: courses.title, description: courses.description, isPublished: courses.isPublished, isOpen: courses.isOpen, hasCohorts: courses.hasCohorts, joinCode: courses.joinCode, dailyRuns: courses.dailyRuns, includedRuns: courses.includedRuns,
      isTaught: sql<boolean>`${taughtBy(user)}`, isAssisted: sql<boolean>`${assistedBy()}`, isEnrolled: sql<boolean>`${enrolments.userId} is not null`, got: enrolments.includedRuns, organisation: organisations.name, canJoin: sql<boolean>`${openTo()} and not ${tutoredBy()}`,
      cohort: { name: cohorts.name, startsAt: cohorts.startsAt, endsAt: cohorts.endsAt },
      stream: streams.name,
    }).from(courses).leftJoin(enrolments, and(eq(enrolments.courseId, courses.id), eq(enrolments.userId, user.id)))
      .leftJoin(cohorts, eq(cohorts.id, enrolments.cohortId)).leftJoin(streams, eq(streams.id, enrolments.streamId)).leftJoin(organisations, eq(organisations.id, courses.organisationId)).where(eq(courses.id, id));
    if (!course) throw notFound("Course");
    const mine = await db.select({ stepId: progress.stepId, completedAt: progress.completedAt }).from(progress)
      .innerJoin(steps, eq(steps.id, progress.stepId)).innerJoin(lessons, eq(lessons.id, steps.lessonId)).where(and(eq(progress.userId, user.id), eq(lessons.courseId, id)));
    const { got, joinCode, ...rest } = course;
    /** The runs that a student got with the course, and how many of those they have used. */
    const quota = got === null ? null : { runs: got, used: await usedIncluded(db, id, user.id) };
    return { ...rest, joinCode: course.isTaught ? joinCode : null, quota, tree: await courseTree(db, id, mine) };
  });
});
