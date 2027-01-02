import { and, desc, eq } from "drizzle-orm";
import { balanceOf, creditSettings } from "../../compute/credit";

const MOST = 50;

/** The user's credit, and what last changed it. `isOn` is false while runs are free for everyone. */
export default defineEventHandler(async (event) => {
  const user = requireUser(event);
  const settings = creditSettings();
  if (!settings) return { isOn: false as const };
  const { creditEntries: entries, definitions, runs } = tables;
  const { isLive, marginPercent } = settings;
  return asUser(event, async (db) => ({
    isOn: true as const,
    isTest: !isLive,
    needsCredit: !user.roles.includes("admin"),
    marginPercent,
    micros: await balanceOf(db, user.id, isLive),
    entries: await db.select({ id: entries.id, kind: entries.kind, micros: entries.micros, isSettled: entries.isSettled, createdAt: entries.createdAt, definition: definitions.name })
      .from(entries).leftJoin(runs, eq(runs.id, entries.runId)).leftJoin(definitions, eq(definitions.id, runs.definitionId))
      .where(and(eq(entries.userId, user.id), eq(entries.isLive, isLive))).orderBy(desc(entries.createdAt)).limit(MOST),
  }));
});
