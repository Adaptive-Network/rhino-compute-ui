import type { CohortDates } from "#shared/cohorts";
import { MICROS } from "#shared/credit";
import type { RunStatus } from "#shared/runs";

export const formatMs = (ms: number | null | undefined) =>
  ms == null ? "–" : ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;

/** The unit that Vercel bills storage in. */
export const formatGb = (bytes: number) => (bytes > 0 && bytes < 1e6 ? "< 0.001 GB" : `${Number((bytes / 1e9).toFixed(3))} GB`);

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function formatAgo(date: string | Date) {
  const seconds = (new Date(date).getTime() - Date.now()) / 1000;
  for (const [unit, size] of [["day", 86400], ["hour", 3600], ["minute", 60]] as const)
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return "just now";
}

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });
/** The days of a cohort. It ends at midnight, so its last day is the one before. */
export function formatDates({ startsAt, endsAt }: CohortDates) {
  const [first, last] = [startsAt && day.format(new Date(startsAt)), endsAt && day.format(+new Date(endsAt) - 1)];
  return first && last ? `${first} to ${last}` : first ? `From ${first}` : last ? `Until ${last}` : "No dates";
}

export const statusBadge = (status: RunStatus) => ({
  running: { label: "Running", color: "info" as const, icon: "i-lucide-loader-circle" },
  succeeded: { label: "Succeeded", color: "success" as const, icon: "i-lucide-check" },
  failed: { label: "Failed", color: "error" as const, icon: "i-lucide-x" },
  cancelled: { label: "Cancelled", color: "neutral" as const, icon: "i-lucide-ban" },
})[status];

/** The server's own words where it has them, such as "This definition was changed somewhere else". */
export const errorText = (error: unknown) => {
  const { data, statusMessage, message } = (error ?? {}) as { data?: { statusMessage?: string }; statusMessage?: string; message?: string };
  return data?.statusMessage || statusMessage || message || "Something went wrong";
};

const usd = (digits: number) => new Intl.NumberFormat("en", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
const [cents, fine] = [usd(2), usd(4)];
/** With more decimals below 10 cents, because one run costs about that. */
export const formatUsd = (amount: number | null | undefined) =>
  amount == null ? "–" : amount > 0 && amount < 0.0001 ? "< $0.0001" : amount > 0 && amount < 0.1 ? fine.format(amount) : cents.format(amount);

/** Rounded down, so that it never shows more than there is. */
export const formatCredit = (micros: number) => cents.format(Math.floor(micros / (MICROS / 100)) / 100);
/** With a sign, for what changed it. */
export const formatChange = (micros: number) => `${micros < 0 ? "−" : micros > 0 ? "+" : ""}${formatUsd(Math.abs(micros) / MICROS)}`;

export const formatLessons = (count: number) => `${count} ${count === 1 ? "lesson" : "lessons"}`;
export const formatRuns = (count: number) => `${count} ${count === 1 ? "run" : "runs"}`;
export const formatSteps = (count: number) => `${count} ${count === 1 ? "step" : "steps"}`;
/** For time that people spend, which is never exact to the second. */
export const formatDuration = (seconds: number | null | undefined) => {
  if (seconds == null) return "–";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
