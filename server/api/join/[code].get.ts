/** What a join link is for, to show before someone joins. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const { id: _, isPublished: __, ...cohort } = await cohortByCode(event, getRouterParam(event, "code") ?? "");
  return cohort;
});
