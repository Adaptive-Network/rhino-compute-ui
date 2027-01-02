/** A public course with what is in it, also for visitors. */
export default defineEventHandler((event) => publicCourse(event, uuidParam(event)));
