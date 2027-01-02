// What deleted rows leave behind in other services. Triggers note it in the transaction that deletes them, and this does
// it: at once after the delete, and again every day for what didn't work.
import { asc, eq, inArray, lte, sql } from "drizzle-orm";
import { useDb } from "../db/index.ts";
import { cleanups } from "../db/schema.ts";
import { removeFiles, removeFolder, workspaceFolder } from "./files.ts";
import { removeOldImages } from "./store.ts";
import { computeTarget } from "./target.ts";

const BATCH = 200;

export type Removers = { files: (paths: string[]) => Promise<unknown>; workspace: (id: string) => Promise<unknown> };
const removers: Removers = {
  files: removeFiles,
  workspace: async (id) => {
    await removeFolder(workspaceFolder(id));
    if (computeTarget() === "vercel") await removeOldImages(id);
  },
};

/**
 * Does what is waiting, and gives how much failed. What it takes is hidden from others for an hour and only then
 * deleted, so if this server stops halfway, it turns up again. Removing something twice is fine.
 */
// @lat: [[storage#Storage#Cleaning up]]
export async function cleanUp({ files, workspace }: Removers = removers, stopsAtFailure = false) {
  const db = await useDb();
  let failed = 0;
  while (!(failed && stopsAtFailure)) {
    const due = db.select({ id: cleanups.id }).from(cleanups).where(lte(cleanups.dueAt, sql`now()`)).orderBy(asc(cleanups.id)).limit(BATCH).for("update", { skipLocked: true });
    const taken = await db.update(cleanups).set({ dueAt: sql`now() + interval '1 hour'` }).where(inArray(cleanups.id, due)).returning();
    if (!taken.length) break;
    const done = async (rows: typeof taken, work: () => Promise<unknown>) => {
      if (!rows.length) return;
      const ids = rows.map((row) => row.id);
      try {
        await work();
        await db.delete(cleanups).where(inArray(cleanups.id, ids));
      } catch (error) {
        console.error("Couldn't clean up, and will try again", error);
        failed += rows.length;
        await db.update(cleanups).set({ error: String((error as Error).message).slice(0, 1000) }).where(inArray(cleanups.id, ids));
      }
    };
    const paths = taken.filter((row) => row.kind === "file");
    await done(paths, () => files(paths.map((row) => row.target)));
    for (const row of taken) if (row.kind === "workspace") await done([row], () => workspace(row.target));
  }
  return failed;
}

/** Right after a delete. That has happened, so nothing that goes wrong here may make it look as if it hadn't. */
export const tryCleanUp = () => cleanUp(removers, true).then(() => {}, (error) => void console.error(error));
