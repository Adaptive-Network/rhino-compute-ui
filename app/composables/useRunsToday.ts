/** How many runs the user started today, and how many they can start in each course that they take. */
export const useRunsToday = () => useFetch("/api/me/runs-today", { key: "runs-today", getCachedData: () => undefined, dedupe: "cancel" });
