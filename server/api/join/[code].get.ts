/** What a link is for, to show before someone joins. Visitors can see it too. */
export default defineEventHandler((event) => offerByCode(event, getRouterParam(event, "code") ?? ""));
