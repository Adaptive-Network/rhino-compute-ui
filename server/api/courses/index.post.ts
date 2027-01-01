import { canTeach } from "#shared/roles";

export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  if (!canTeach(user.roles)) throw forbidden("Only instructors can make courses");
  const body = await readObject(event);
  const values = { instructorId: user.id, title: toName(body.title), description: toText(body.description ?? "", 2000), ...(body.dailyRuns !== undefined && { dailyRuns: toDailyRuns(body.dailyRuns) }) };
  const [course] = await asUser(event, (db) => db.insert(tables.courses).values(values).returning({ id: tables.courses.id }));
  return course;
});
