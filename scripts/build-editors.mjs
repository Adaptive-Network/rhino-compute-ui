// Builds every NodePen version in editors/versions.json into public/editors/<id>.
//   node scripts/build-editors.mjs            all versions (unchanged ones come from the cache)
//   node scripts/build-editors.mjs vue react  only these
// A version is a release of the @adaptive-network packages or any commit. GitHub Packages asks for a token even to read,
// so without NODE_AUTH_TOKEN a release is packed from its tag instead, which gives the same packages.
// NODEPEN_REPO can point at a local checkout, to try commits that aren't pushed yet.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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
  const hash = createHash("sha256").update(JSON.stringify([version.flavor, version.ref, version.layer, version.release]));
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

const SCOPE = "@adaptive-network";
// What a host page needs beside the NodePen package, in versions that the packages allow.
const TOOLS = {
  vue: { nuxt: "4.7.1", vue: "3.5.48" },
  react: { react: "^19.2.5", "react-dom": "^19.2.5", vite: "^8.4.6", "@vitejs/plugin-react": "^6.4.0" },
};
const install = ["install", "--no-audit", "--no-fund", "--loglevel=error"];

async function checkOut(ref, folder) {
  mkdirSync(folder, { recursive: true });
  await run("git", ["init", "-q"], folder);
  await run("git", ["fetch", "-q", "--depth", "1", repo, ref], folder);
  await run("git", ["checkout", "-q", "-f", "FETCH_HEAD"], folder);
  await run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], folder);
}

/** Packs a release from its tag, the way the publish workflow of nodepen-nodes does. */
async function pack(release, names, folder) {
  await checkOut(`refs/tags/${release}`, folder);
  await run("node", ["scripts/set-version.mjs", release.replace(/^v/, "")], folder);
  await run("npm", ["run", "build"], folder);
  return Object.fromEntries(await Promise.all(names.map(async (name) => {
    const target = join(folder, "packed", name);
    mkdirSync(target, { recursive: true });
    await run("npm", ["pack", `./src/packages/${name}`, "--pack-destination", target], folder);
    return [`${SCOPE}/nodepen-${name}`, `file:${join(target, readdirSync(target)[0])}`];
  })));
}

/** A folder with the released packages installed, as in any app that uses them. */
async function fromRelease({ flavor, release }, workspace) {
  const names = ["core", flavor === "vue" ? "nuxt" : "react"];
  const hasToken = !!process.env.NODE_AUTH_TOKEN;
  const packages = hasToken
    ? Object.fromEntries(names.map((name) => [`${SCOPE}/nodepen-${name}`, release.replace(/^v/, "")]))
    : await pack(release, names, join(workspace, "source"));
  const app = join(workspace, "app");
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, "package.json"), JSON.stringify({ private: true, type: "module", dependencies: { ...packages, ...TOOLS[flavor] } }));
  // npm fills in the variable itself, so the token is never written to a file.
  if (hasToken) writeFileSync(join(app, ".npmrc"), `${SCOPE}:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=\${NODE_AUTH_TOKEN}\n`);
  await run("npm", install, app);
  const name = `${SCOPE}/nodepen-${names[1]}`;
  return { folder: app, source: name, styles: `${name}/styles.css` };
}

/** A checkout from before the packages were split, with its own tools installed. */
async function fromCommit({ flavor, ref, layer }, workspace) {
  await checkOut(ref, workspace);
  await run("npm", ["run", "build"], workspace);
  if (flavor === "react") return { folder: workspace, source: join(workspace, "dist/index.mjs"), styles: join(workspace, "dist/styles.css") };
  const folder = join(workspace, layer);
  await run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error", "--ignore-scripts"], folder);
  return { folder, source: ".." };
}

async function build(version, out) {
  const workspace = join(cache, `src-${version.id}`);
  rmSync(workspace, { recursive: true, force: true });
  const { folder, source, styles } = await (version.release ? fromRelease : fromCommit)(version, workspace);

  const env = { EDITOR_BASE: `/editors/${version.id}/`, EDITOR_SOURCE: source, EDITOR_STYLES: styles ?? "" };
  const host = join(folder, ".host");
  const isVue = version.flavor === "vue";
  copyHost(version, host, isVue ? "app" : ".");
  if (isVue) await run("npx", ["nuxt", "generate", ".host"], folder, env);
  else await run("npx", ["vite", "build", "--config", ".host/vite.config.ts"], folder, env);
  const built = join(host, isVue ? ".output/public" : "dist");
  const partial = `${out}.partial`;
  rmSync(partial, { recursive: true, force: true });
  cpSync(built, partial, { recursive: true });
  renameSync(partial, out);
  // The workspace and its node_modules are large, and only the result is needed again.
  rmSync(workspace, { recursive: true, force: true });
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !versions.some((version) => version.id === id));
if (unknown.length) throw new Error(`Not in editors/versions.json: ${unknown.join(", ")}`);

await Promise.all(versions.filter(({ id }) => !wanted.length || wanted.includes(id)).map(async (version) => {
  const key = keyOf(version);
  const out = join(cache, key);
  if (existsSync(out)) console.log(`${version.id}: cached`);
  else {
    console.log(`${version.id}: building ${version.flavor} ${version.release ? `release ${version.release}` : `at ${version.ref}`}`);
    mkdirSync(cache, { recursive: true });
    await build(version, out);
    console.log(`${version.id}: built`);
  }
  const target = join(root, "public/editors", version.id);
  rmSync(target, { recursive: true, force: true });
  cpSync(out, target, { recursive: true });
}));
