// Pure helpers: snapshot names, and what each kind of sandbox may reach. No SDK calls, so tests need no Vercel.
import { createHash } from "node:crypto";
import type { NetworkPolicy } from "@vercel/sandbox";
import type { Package } from "../../shared/runs.ts";

/** Yak names and versions end up in a command and in snapshot names. */
export const SAFE = /^[\w.-]{1,100}$/;

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);

export const baseName = (vmVersion: string) => `np-base-${vmVersion}`;

export type Contents = { id: string; packages: Package[]; plugins: { sha256: string }[] };

/** Every workspace has a snapshot of its own, and one with nothing added runs on the base itself. */
export function imageName(vmVersion: string, { id, packages, plugins }: Contents) {
  const parts = [...packages.map((item) => `${item.name}@${item.version}`), ...plugins.map((plugin) => plugin.sha256)];
  return parts.length ? `np-ws-${hash(id)}-${hash([vmVersion, ...parts.sort()].join("\n"))}` : baseName(vmVersion);
}

export const runName = (runId: string) => `np-run-${runId}`;

export const BASE_HOSTS = [
  "dot.net",
  "dotnet.microsoft.com",
  "builds.dotnet.microsoft.com",
  "ci.dot.net",
  "api.nuget.org",
  "mcneel-packages.s3.amazonaws.com",
  "mirrors.edge.kernel.org",
];
export const YAK_HOSTS = ["yak.rhino3d.com", "files.mcneel.com"];
/** Rhino asks this host for its licence. Without it, Grasshopper doesn't load. */
export const SOLVE_HOSTS = ["cloudzoo.rhino3d.com"];

export const allow = (hosts: string[]): NetworkPolicy => ({ allow: Object.fromEntries(hosts.map((host) => [host, []])) });
