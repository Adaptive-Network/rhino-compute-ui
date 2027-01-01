export default defineEventHandler(async (event) => {
  requireUser(event);
  const body = await readObject(event);
  return addCohort(event, uuidParam(event), { name: toName(body.name), startsAt: toDate(body.startsAt ?? null), endsAt: toDate(body.endsAt ?? null) });
});
