/** Sets how many people can register for the beta, for admins. */
export default defineEventHandler(async (event) => {
  requireUser(event);
  const places = toPlaces((await readObject(event)).places);
  if (!(await isAllowedTo(event, "admin", "app:main"))) throw forbidden("Only admins can change the beta");
  await setBetaPlaces(places);
  return { places };
});
