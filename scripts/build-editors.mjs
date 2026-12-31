// Builds every NodePen version in editors/versions.json into public/editors/<id>.
//   node scripts/build-editors.mjs            all versions (unchanged ones come from the cache)
//   node scripts/build-editors.mjs vue react  only these
// NODEPEN_REPO can point at a local checkout, to try commits that aren't pushed yet.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
// Vercel keeps node_modules between builds, so cached versions survive there too.
const cache = join(root, "node_modules/.cache/nodepen-editors");
const { repository, versions } = JSON.parse(readFileSync(join(root, "editors/versions.json"), "utf8"));
const repo = process.env.NODEPEN_REPO ?? repository;

const run = (cmd, args, cwd, env = {}) => new Promise((resolve, reject) => {
  // Vercel sets NODE_ENV=production, which would leave out the build tools. NITRO_PRESET keeps a Nuxt host from
  // using Vercel's own output folder there.
  const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32", env: { ...process.env, NODE_ENV: "", NITRO_PRESET: "static", NUXT_TELEMETRY_DISABLED: "1", ...env } });
  // Versions build side by side, so their output is only shown when something fails.
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (output += chunk));
  child.on("error", reject);
  child.on("close", (code) => (code ? reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}\n${output.slice(-8000)}`)) : resolve()));
});

const files = (dir) => readdirSync(dir).sort().flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : [path];
});

/** A version is rebuilt when its entry, its host or the protocol changes. */
const keyOf = (version) => {
  const hash = createHash("sha256").update(JSON.stringify([version.flavor, version.ref, version.layer]));
  for (const path of [...files(join(root, `editors/host-${version.flavor}`)), join(root, "editors/bridge.ts"), join(root, "shared/editor-protocol.ts")])
    hash.update(readFileSync(path));
  return `${version.id}-${hash.digest("hex").slice(0, 12)}`;
};

const copyHost = (version, host, sources) => {
  rmSync(host, { recursive: true, force: true });
  cpSync(join(root, `editors/host-${version.flavor}`), host, { recursive: true });
  cpSync(join(root, "editors/bridge.ts"), join(host, sources, "bridge.ts"));
  cpSync(join(root, "shared/editor-protocol.ts"), join(host, sources, "editor-protocol.ts"));
};

async function build(version, out) {
  const checkout = join(cache, `src-${version.id}`);
  if (!existsSync(join(checkout, ".git"))) {
    mkdirSync(checkout, { recursive: true });
    await run("git", ["init", "-q"], checkout);
  }
  await run("git", ["fetch", "-q", "--depth", "1", repo, version.ref], checkout);
  await run("git", ["checkout", "-q", "-f", "FETCH_HEAD"], checkout);
  await run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], checkout);
  await run("npm", ["run", "build"], checkout);

  const env = { EDITOR_BASE: `/editors/${version.id}/` };
  let built;
  if (version.flavor === "vue") {
    const layer = join(checkout, version.layer);
    const host = join(layer, ".host");
    await run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error", "--ignore-scripts"], layer);
    copyHost(version, host, "app");
    await run("npx", ["nuxt", "generate", ".host"], layer, env);
    built = join(host, ".output/public");
  } else {
    const host = join(checkout, ".host");
    copyHost(version, host, ".");
    await run("npx", ["vite", "build", "--config", ".host/vite.config.ts"], checkout, env);
    built = join(host, "dist");
  }
  const partial = `${out}.partial`;
  rmSync(partial, { recursive: true, force: true });
  cpSync(built, partial, { recursive: true });
  renameSync(partial, out);
  // The checkout and its node_modules are large, and only the result is needed again.
  rmSync(checkout, { recursive: true, force: true });
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !versions.some((version) => version.id === id));
if (unknown.length) throw new Error(`Not in editors/versions.json: ${unknown.join(", ")}`);

await Promise.all(versions.filter(({ id }) => !wanted.length || wanted.includes(id)).map(async (version) => {
  const key = keyOf(version);
  const out = join(cache, key);
  if (existsSync(out)) console.log(`${version.id}: cached`);
  else {
    console.log(`${version.id}: building ${version.flavor} at ${version.ref}`);
    mkdirSync(cache, { recursive: true });
    await build(version, out);
    console.log(`${version.id}: built`);
  }
  const target = join(root, "public/editors", version.id);
  rmSync(target, { recursive: true, force: true });
  cpSync(out, target, { recursive: true });
}));
