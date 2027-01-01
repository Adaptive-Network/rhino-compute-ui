// Packs a release of nodepen-nodes from its tag into vendor/, and points package.json at it.
//   pnpm nodepen:update 0.0.2
// The packages are on GitHub Packages too, but that asks for a token even to read, on every machine that installs.
// NODEPEN_REPO can point at a local checkout, to try a tag that isn't pushed yet.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tag = process.argv[2];
if (!tag) throw new Error("Which release? Such as: pnpm nodepen:update 0.0.2");
const version = tag.replace(/^v/, "");
const root = join(import.meta.dirname, "..");
const vendor = join(root, "vendor");
const source = mkdtempSync(join(tmpdir(), "nodepen-"));
const run = (cmd, args, cwd = source) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

try {
  // The same steps as the publish workflow of nodepen-nodes.
  run("git", ["clone", "-q", "--depth", "1", "--branch", tag, process.env.NODEPEN_REPO ?? "https://github.com/Adaptive-Network/nodepen-nodes", "."]);
  run("npm", ["ci", "--no-audit", "--no-fund"]);
  run("node", ["scripts/set-version.mjs", version]);
  run("npm", ["run", "build"]);
  mkdirSync(vendor, { recursive: true });
  for (const name of readdirSync(vendor)) if (name.startsWith("adaptive-network-nodepen-")) rmSync(join(vendor, name));
  for (const name of ["core", "nuxt"]) run("npm", ["pack", `./src/packages/${name}`, "--pack-destination", vendor]);
} finally {
  rmSync(source, { recursive: true, force: true });
}

const file = join(root, "package.json");
const manifest = JSON.parse(readFileSync(file, "utf8"));
const core = "@adaptive-network/nodepen-core";
for (const name of ["core", "nuxt"]) manifest.dependencies[`@adaptive-network/nodepen-${name}`] = `file:vendor/adaptive-network-nodepen-${name}-${version}.tgz`;
// The Nuxt package asks for its core by version, which pnpm would look for in the registry.
manifest.pnpm.overrides[core] = manifest.dependencies[core];
writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
run("pnpm", ["install"], root);
