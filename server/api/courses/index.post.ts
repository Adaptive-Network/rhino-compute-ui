export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const body = await readObject(event);
  const organisationId = await toOrganisation(event, body.organisationId);
  if (!organisationId && !(await isAllowedTo(event, "can_teach", "app:main"))) throw forbidden("Only instructors can make courses");
  const id = crypto.randomUUID();
  const values = {
    id, organisationId, instructorId: user.id, title: toName(body.title), description: toText(body.description ?? "", 2000),
    ...(body.isOpen !== undefined && { isOpen: toBoolean(body.isOpen) }),
    ...(body.hasCohorts !== undefined && { hasCohorts: toBoolean(body.hasCohorts) }),
    ...(body.dailyRuns !== undefined && { dailyRuns: toDailyRuns(body.dailyRuns) }),
    ...(body.includedRuns !== undefined && { includedRuns: toIncludedRuns(body.includedRuns) }),
  };
  const [course] = await asUser(event, (db) => db.insert(tables.courses).values(values).returning({ id: tables.courses.id }), { courses_edit: id });
  return course;
});
