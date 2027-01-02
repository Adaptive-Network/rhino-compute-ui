/** Whether new people can register now, also for visitors. */
export default defineEventHandler(async () => {
  const { places, used } = await betaPlaces();
  return { isOpen: used < places, isFull: places > 0 && used >= places };
});
