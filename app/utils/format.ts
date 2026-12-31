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
