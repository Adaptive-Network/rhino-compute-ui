/** The runs that the user started today: in all, and in each course that they take, with its limit. */
export default defineEventHandler((event) => {
  const user = requireUser(event);
  return asUser(event, async (db) => ({ ...(await usageToday(db, user)), resetsAt: nextDay() }));
});
