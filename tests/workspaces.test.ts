import { strToU8, unzipSync, zipSync } from "fflate";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { folderSize, putFile, readFile, removeFolder, workspaceFolder } from "../server/compute/files";
import { PluginError, toYak } from "../server/compute/plugin";
import type { SandboxRecord } from "../server/compute/sandbox";
import { SHARED } from "../server/compute/sandbox";
import { recordExpired, recordRhinoStart, recordSnapshot, retireSandbox, spendByWorkspace, usageOf } from "../server/compute/usage";
import { useDb } from "../server/db/index";
import { rhinoStarts, runs, snapshots, workspaces } from "../server/db/schema";
import { selectRuns } from "../server/utils/runs";
import { rhinoUsd, sandboxUsd, snapshotUsd } from "../shared/prices";
import type { LibraryTemplate } from "../shared/nodepen";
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

const use = { workspaceId: "default", runId: null, userId: null, region: "iad1", vcpus: 2, memoryMb: 4096, activeCpuMs: 0 };

describe("usage", () => {
  // @lat: [[tests#Tests#Workspaces#Usage outlives Vercel's list]]
  it("keeps counting sandboxes that Vercel has forgotten", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const box = (name: string, createdAt: number, durationMs: number | null, isStopped = true): SandboxRecord => ({ ...use, name, createdAt, durationMs, isStopped });
    let read: string[] = [];
    const list = (...boxes: SandboxRecord[]) => async function* () {
      read = [];
      for (const item of boxes) { read.push(item.name); yield item; }
    };
    const now = Date.now();
    expect(await usageOf("default", null, list(box("b", now - 1000, null, false), box("a", now - 5000, 60_000)))).toMatchObject({ sandboxRuns: 2, averageMs: 60_000, isCurrent: true });
    // `b` has finished, and `a` is no longer listed.
    expect(await usageOf("default", null, list(box("c", now, 30_000), box("b", now - 1000, 90_000)))).toMatchObject({ sandboxRuns: 3, averageMs: 60_000 });
    // Nothing older than `c` can still change, so the list isn't read to its end.
    await usageOf("default", null, list(box("c", now, 30_000), box("b", now - 1000, 90_000), box("a", now - 5000, 60_000)));
    expect(read).toEqual(["c", "b"]);
    const failing = async function* (): AsyncGenerator<SandboxRecord> { throw new Error("offline"); };
    expect(await usageOf("default", null, failing)).toMatchObject({ sandboxRuns: 3, isCurrent: false });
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

describe("spend", () => {
  // @lat: [[tests#Tests#Workspaces#Prices]]
  it("bills started minutes, active CPU and stored gigabytes", () => {
    const hour = 3_600_000;
    // 30 minutes of CPU at $0.128, and an hour of 4 GB at $0.0212.
    expect(sandboxUsd({ region: "iad1", durationMs: hour, activeCpuMs: hour / 2, memoryMb: 4096 })).toBeCloseTo(0.064 + 0.0848, 5);
    expect(sandboxUsd({ region: "syd1", durationMs: hour, activeCpuMs: hour, memoryMb: 1024 })).toBeCloseTo(0.18 + 0.0298, 5);
    expect(rhinoUsd(2, hour)).toBeCloseTo(0.2);
    expect(rhinoUsd(1, 61_000)).toBeCloseTo((2 / 60) * 0.1);
    expect(snapshotUsd(5e9, 30 * 24 * hour)).toBeCloseTo(0.4);
  });

  // @lat: [[tests#Tests#Workspaces#Expired snapshots cost nothing more]]
  it("counts a snapshot's storage until it expired", async () => {
    const day = 24 * 3_600_000;
    const madeAt = Date.now() - 60 * day;
    const ids = ["expired", "kept"];
    await (await useDb()).insert(snapshots).values(ids.map((id) => ({ id, sandbox: id, workspaceId: id, sizeBytes: 5e9, createdAt: new Date(madeAt) })));
    await recordExpired("expired", async () => new Date(madeAt + 30 * day));
    await recordExpired("kept", async () => null);
    const spend = await spendByWorkspace(ids, null);
    expect(spend.expired!.vercelUsd).toBeCloseTo(0.4);
    expect(spend.kept!.vercelUsd).toBeCloseTo(0.8);
  });

  // @lat: [[tests#Tests#Workspaces#Spend outlives sandboxes]]
  it("keeps what a deleted sandbox cost, and charges its run and workspace only for their own", async () => {
    const db = await useDb();
    await db.insert(workspaces).values({ id: "default", name: "Test" });
    const [run] = await db.insert(runs).values({ kind: "build", workspaceId: "default" }).returning();
    const before = (await spendByWorkspace(["default"], null)).default ?? { vercelUsd: 0, rhinoUsd: 0 };
    const createdAt = Date.now() - 600_000;
    const box = (name: string, workspaceId: string): SandboxRecord => ({ ...use, name, workspaceId, runId: run!.id, createdAt, durationMs: 660_000, isStopped: true });
    const removed: string[] = [];
    const retire = (record: SandboxRecord) => retireSandbox(record.name, {
      end: async () => record,
      remove: async (name) => { removed.push(name); },
      list: async function* () { yield* []; },
    });
    await recordRhinoStart("run"); // Now, so Rhino has the last minute of the eleven.
    await recordSnapshot("image", "default", async () => ({ id: "snap", sizeBytes: 5e9 }));
    await retire(box("run", "default"));
    await retire(box("image", "default"));
    await retire(box("base", SHARED));
    expect(removed).toEqual(["run", "image", "base"]);
    expect(await db.select().from(rhinoStarts)).toEqual([]);

    const cost = sandboxUsd({ ...use, durationMs: 660_000 });
    const all = await spendByWorkspace(["default", SHARED], null);
    expect(all.default!.vercelUsd - before.vercelUsd).toBeCloseTo(2 * cost, 5);
    expect(all.default!.rhinoUsd - before.rhinoUsd).toBeCloseTo(rhinoUsd(2, 60_000), 6);
    expect(all[SHARED]!.vercelUsd).toBeCloseTo(cost, 6);
    const [row] = await selectRuns(db);
    expect(row!.vercelUsd).toBeCloseTo(2 * cost, 6);
    expect(row!.rhinoUsd).toBeCloseTo(rhinoUsd(2, 60_000), 6);
  });
});
