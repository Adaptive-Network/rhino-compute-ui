/** What the user has paid in advance for their runs. Everyone who calls this shares one request. */
export function useCredit() {
  const { data: credit, refresh, error } = useFetch("/api/credit", { key: "credit" });
  return { credit, refresh, error };
}
