import { strToU8, unzipSync, zipSync } from "fflate";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { folderSize, putFile, readFile, removeFolder, workspaceFolder } from "../server/compute/files";
import { PluginError, toYak } from "../server/compute/plugin";
import type { SandboxRecord } from "../server/compute/sandbox";
import { usageOf } from "../server/compute/usage";
import type { LibraryTemplate } from "../shared/editor-protocol";
import { visibleTemplates } from "../shared/templates";

beforeAll(() => {
  process.env.PGLITE_DIR = "memory://";
  for (const name of ["DATABASE_URL", "BLOB_STORE_ID", "BLOB_READ_WRITE_TOKEN", "LOCAL_COMPUTE_URL"]) delete process.env[name];
});

// @lat: [[tests#Tests#Workspaces#Uploads become packages]]
it("puts the plugin at the top of a package, and refuses files without one", () => {
  const id = "12345678-aaaa";
  const pathsIn = (yak: { content: Uint8Array }) => Object.keys(unzipSync(yak.content)).sort();
  const zip = (...paths: string[]) => zipSync(Object.fromEntries(paths.map((path) => [path, strToU8("x")])));
  const single = toYak("My Plugin.gha", strToU8("x"), id);
  expect(single.fileName).toBe("My-Plugin-12345678-1.0.0-any-any.yak");
  expect(pathsIn(single)).toEqual(["My Plugin.gha", "manifest.yml"]);
  expect(pathsIn(toYak("a.zip", zip("Tool/readme.txt", "Tool/Tool.gha", "Tool/lib/Dep.dll", "__MACOSX/Tool/._Tool.gha"), id))).toEqual(["Tool.gha", "lib/Dep.dll", "manifest.yml", "readme.txt"]);
  expect(pathsIn(toYak("a.zip", zip("Tool/net48/Tool.gha", "Tool/net7.0/Tool.gha"), id))).toEqual(["manifest.yml", "net48/Tool.gha", "net7.0/Tool.gha"]);
  for (const bad of [zip("readme.txt"), zip("../Tool.gha"), strToU8("not a zip")]) expect(() => toYak("a.zip", bad, id)).toThrow(PluginError);
});

// @lat: [[tests#Tests#Workspaces#Marked components]]
it("offers plugin components by the workspace's filter", () => {
  const make = (guid: string, more = {}) => ({ guid, isPlugin: false, isMarked: false, ...more }) as LibraryTemplate;
  const base = [make("slider")];
  const library = [make("slider"), make("circle"), make("marked", { isPlugin: true, isMarked: true }), make("plain", { isPlugin: true })];
  const shown = (hasOwnList: boolean, filter: "all" | "marked") => visibleTemplates({ base, hasOwnList, library, filter }).map((template) => template.guid);
  expect(shown(false, "all")).toEqual(["slider", "circle", "marked", "plain"]);
  expect(shown(false, "marked")).toEqual(["slider", "circle", "marked"]);
  expect(shown(true, "all")).toEqual(["slider", "marked", "plain"]);
});

describe("usage", () => {
  // @lat: [[tests#Tests#Workspaces#Usage outlives Vercel's list]]
  it("keeps counting sandboxes that Vercel has forgotten", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const box = (name: string, createdAt: number, durationMs: number | null, isStopped = true): SandboxRecord => ({ name, createdAt, durationMs, isStopped });
    let read: string[] = [];
    const list = (...boxes: SandboxRecord[]) => async function* () {
      read = [];
      for (const item of boxes) { read.push(item.name); yield item; }
    };
    const now = Date.now();
    expect(await usageOf("default", list(box("b", now - 1000, null, false), box("a", now - 5000, 60_000)))).toMatchObject({ sandboxRuns: 2, averageMs: 60_000, isCurrent: true });
    // `b` has finished, and `a` is no longer listed.
    expect(await usageOf("default", list(box("c", now, 30_000), box("b", now - 1000, 90_000)))).toMatchObject({ sandboxRuns: 3, averageMs: 60_000 });
    // Nothing older than `c` can still change, so the list isn't read to its end.
    await usageOf("default", list(box("c", now, 30_000), box("b", now - 1000, 90_000), box("a", now - 5000, 60_000)));
    expect(read).toEqual(["c", "b"]);
    const failing = async function* (): AsyncGenerator<SandboxRecord> { throw new Error("offline"); };
    expect(await usageOf("default", failing)).toMatchObject({ sandboxRuns: 3, isCurrent: false });
  });

  // @lat: [[tests#Tests#Workspaces#Files go with their workspace]]
  it("adds up and removes the files of one workspace", async () => {
    await putFile("workspaces/one/plugins/x", Buffer.from([1, 2, 3]));
    await putFile("workspaces/one/runs/y/output.json", "{}");
    await putFile("workspaces/one/runs/y/output.json", "{ }"); // A retried step writes it again.
    await putFile("workspaces/one-more/plugins/z", "12345");
    expect(await folderSize(workspaceFolder("one"))).toBe(6);
    await removeFolder(workspaceFolder("one"));
    expect(await folderSize(workspaceFolder("one"))).toBe(0);
    expect((await readFile("workspaces/one-more/plugins/z"))?.toString()).toBe("12345");
  });
});
