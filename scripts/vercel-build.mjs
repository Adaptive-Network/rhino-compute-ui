// The Vercel build: sandbox files first, then the tables, then the app.
import { execFileSync } from "node:child_process";
import postgres from "postgres";

const run = (...args) => execFileSync(args[0], args.slice(1), { stdio: "inherit" });

/** OpenFGA makes its own tables when it starts, but not the database for them. See openfga/start.sh. */
async function addFgaDatabase() {
  const sql = postgres(process.env.DATABASE_URL.replace("-pooler.", "."), { max: 1, prepare: false });
  try {
    if (!(await sql`select 1 from pg_database where datname = 'openfga'`).length) await sql`create database openfga`;
  } catch (error) {
    // Two builds at once: the other one made it.
    if (!["42P04", "23505"].includes(error.code)) throw error;
  } finally {
    await sql.end();
  }
}

run("node", "scripts/embed-vm.mjs");
if (process.env.DATABASE_URL) {
  await addFgaDatabase();
  run("npx", "drizzle-kit", "migrate");
} else console.warn("DATABASE_URL is not set, so the tables were not created. The app needs it at run time.");
run("npx", "nuxt", "build");
