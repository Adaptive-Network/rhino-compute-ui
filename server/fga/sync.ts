// Keeps OpenFGA in step with the database, which stays the source of truth. Triggers write down every change that
// matters to OpenFGA in the same transaction, and this sends them on, in order, before the next question is asked.
import { createHash } from "node:crypto";
import { asc, eq, inArray, sql } from "drizzle-orm";
import model from "../../openfga/model.json";
import { type Db, useDb } from "../db/index";
import { fgaChanges, fgaModels } from "../db/schema";
import { type FgaStore, type Tuple, createStore, writeModel, writeTuples } from "./client";

const hash = createHash("sha256").update(JSON.stringify(model)).digest("hex");
const holder = globalThis as typeof globalThis & { __fgaStore?: FgaStore };

/** One at a time across all servers, until the transaction ends. */
const lock = (db: Db) => db.execute(sql`select pg_advisory_xact_lock(hashtext('openfga'))`);

/** This version's model in OpenFGA. The first request of a new version adds it, and the very first one fills OpenFGA. */
async function useStore(): Promise<FgaStore> {
  if (holder.__fgaStore) return holder.__fgaStore;
  const db = await useDb();
  const find = (from: Db) => from.select({ storeId: fgaModels.storeId, modelId: fgaModels.modelId }).from(fgaModels).where(eq(fgaModels.hash, hash));
  let [store] = await find(db);
  store ??= await db.transaction(async (tx) => {
    await lock(tx);
    const [other] = await find(tx);
    if (other) return other;
    const [older] = await tx.select({ storeId: fgaModels.storeId }).from(fgaModels).limit(1);
    const storeId = older?.storeId ?? (await createStore("rhino-compute-ui"));
    const added = { storeId, modelId: await writeModel(storeId, model) };
    await tx.insert(fgaModels).values({ hash, ...added });
    await resendAll(tx);
    return added;
  });
  return (holder.__fgaStore = store);
}

/** Puts everything there is in front of the other changes, as a new version may say more about it than the last one did. */
export async function resendAll(tx: Db) {
  await tx.execute(sql`select fga_resend()`);
  // A removal that isn't committed yet has a lower number already, but isn't in what was read for this. It has to come
  // last, or OpenFGA would keep what was removed. Rows of this transaction are those that the function added.
  await tx.execute(sql`with added as (delete from fga_changes where xmin = pg_current_xact_id()::xid returning *)
    insert into fga_changes (id, is_delete, "user", relation, object) select id - ${sql.raw(String(2 ** 52))}, is_delete, "user", relation, object from added`);
}

const BATCH = 100;

/** Sends what has changed. When OpenFGA can't be reached this throws, so nobody is judged by what was true before. */
// @lat: [[organisations#Organisations#Keeping OpenFGA in step]]
export async function syncedStore(): Promise<FgaStore> {
  const store = await useStore();
  const db = await useDb();
  for (;;) {
    const [waiting] = await db.select({ id: fgaChanges.id }).from(fgaChanges).limit(1);
    if (!waiting) return store;
    await db.transaction(async (tx) => {
      await lock(tx);
      const changes = await tx.select().from(fgaChanges).orderBy(asc(fgaChanges.id)).limit(BATCH);
      if (!changes.length) return;
      // OpenFGA takes a tuple once per request, so only the last change to each counts.
      const last = new Map(changes.map(({ isDelete, user, relation, object }) => [`${user} ${relation} ${object}`, { isDelete, tuple: { user, relation, object } satisfies Tuple }]));
      const of = (isDelete: boolean) => [...last.values()].filter((change) => change.isDelete === isDelete).map((change) => change.tuple);
      await writeTuples(store, of(false), of(true));
      await tx.delete(fgaChanges).where(inArray(fgaChanges.id, changes.map((change) => change.id)));
    });
  }
}
