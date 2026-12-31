// The database: a Postgres server when DATABASE_URL is set (such as Neon), and otherwise PGlite, which is Postgres in
// this process with its files in .data/. Workflow steps are bundled apart from the API routes but run in the same
// process, and PGlite allows only one connection, so the connection is kept on globalThis.
import { join } from "node:path";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core/session";
import * as schema from "./schema.ts";
import { seed } from "./seed.ts";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
const holder = globalThis as typeof globalThis & { __rhinoDb?: Promise<Db> };

export const databaseKind = () => (process.env.DATABASE_URL ? "postgres" : "pglite");

export const useDb = () => (holder.__rhinoDb ??= open().catch((error) => {
  holder.__rhinoDb = undefined;
  throw error;
}));

// @lat: [[storage#Storage#Database]]
async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  let db: Db;
  if (url) {
    const [{ drizzle }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("postgres")]);
    // Neon's pooler doesn't keep prepared statements. Its tables come from `pnpm db:migrate`.
    db = drizzle(postgres(url, { prepare: false, max: 5 }), { schema, casing: "snake_case" });
  } else {
    if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. Files don't last on Vercel, so the local database can't be used there.");
    const [{ drizzle }, { migrate }, { PGlite }] = await Promise.all([
      import("drizzle-orm/pglite"), import("drizzle-orm/pglite/migrator"), import("@electric-sql/pglite"),
    ]);
    const { mkdirSync } = await import("node:fs");
    const dir = process.env.PGLITE_DIR ?? join(process.cwd(), ".data/db");
    if (!dir.startsWith("memory://")) mkdirSync(dir, { recursive: true });
    const local = drizzle(new PGlite(dir), { schema, casing: "snake_case" });
    await migrate(local, { migrationsFolder: join(process.cwd(), "server/db/migrations") });
    db = local;
  }
  await seed(db);
  return db;
}
