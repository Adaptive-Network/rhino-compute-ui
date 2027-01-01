/** Changes only what is in the body. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const id = uuidParam(event);
  const body = await readObject(event);
  await changeCohort(event, id, {
    ...(body.name !== undefined && { name: toName(body.name) }),
    ...(body.startsAt !== undefined && { startsAt: toDate(body.startsAt) }),
    ...(body.endsAt !== undefined && { endsAt: toDate(body.endsAt) }),
  });
  return { id };
});
