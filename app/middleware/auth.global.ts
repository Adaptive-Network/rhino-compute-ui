/** What visitors can see too: the library, pages to join a course, and the beta. */
const FOR_VISITORS = /^\/(library|join|beta)(\/|$)/;

/** Sends people who aren't signed in to the sign-in page, and back to where they were going afterwards. */
export default defineNuxtRouteMiddleware(async (to) => {
  const { user, load } = useUser();
  if (user.value === undefined) {
    try {
      await load();
    } catch (error) {
      return abortNavigation({ statusCode: (error as { status?: number }).status ?? 500, statusMessage: errorText(error), fatal: true });
    }
  }
  if (to.path === "/sign-in") return user.value ? navigateTo("/") : undefined;
  if (!user.value && FOR_VISITORS.test(to.path)) return setPageLayout("public");
  if (!user.value) return navigateTo({ path: "/sign-in", query: to.fullPath === "/" ? {} : { next: to.fullPath } });
});
