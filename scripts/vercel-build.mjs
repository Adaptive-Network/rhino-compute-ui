// The Vercel build: editors and sandbox files first, then the tables, then the app.
import { execFileSync } from "node:child_process";

const run = (...args) => execFileSync(args[0], args.slice(1), { stdio: "inherit" });
run("node", "scripts/embed-vm.mjs");
run("node", "scripts/build-editors.mjs");
if (process.env.DATABASE_URL) run("npx", "drizzle-kit", "migrate");
else console.warn("DATABASE_URL is not set, so the tables were not created. The app needs it at run time.");
run("npx", "nuxt", "build");
