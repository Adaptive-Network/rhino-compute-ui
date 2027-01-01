/** The courses that the user can see. The sidebar and the home page share one list. */
export const useCourses = () => useFetch("/api/courses", { key: "courses", getCachedData: () => undefined, dedupe: "defer" });
