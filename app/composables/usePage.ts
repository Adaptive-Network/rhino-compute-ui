type Page = {
  title: string;
  /** What the page is in, such as the course of a step. */
  parent?: { label: string; to: string };
  /** The course that the page is about, whose runs the footer shows. */
  courseId?: string;
  /** Takes all the room between the sidebar and the footer, and scrolls on its own. */
  isFull?: boolean;
};

const useActivePage = () => useState<Page>("page", () => ({ title: "" }));

/** What the app shows around the page: see `app/layouts/default.vue`. */
export const useCurrentPage = () => readonly(useActivePage());

/** Names the page, for the browser's tab and the footer. */
// @lat: [[layout#Layout#Footer]]
export function usePage(page: string | (() => Page)) {
  const active = useActivePage();
  const current = computed(() => (typeof page === "string" ? { title: page } : page()));
  useHead({ title: () => current.value.title });
  watchEffect(() => { active.value = current.value; });
}
