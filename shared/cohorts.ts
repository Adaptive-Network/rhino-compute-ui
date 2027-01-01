export type CohortDates = { startsAt: Date | string | null; endsAt: Date | string | null };
export type CohortState = "upcoming" | "running" | "ended";

/** Where a cohort is between its dates. Without a date, that side is open. */
// @lat: [[cohorts#Cohorts#Dates]]
export const cohortState = ({ startsAt, endsAt }: CohortDates, now = Date.now()): CohortState =>
  endsAt && +new Date(endsAt) <= now ? "ended" : startsAt && +new Date(startsAt) > now ? "upcoming" : "running";
