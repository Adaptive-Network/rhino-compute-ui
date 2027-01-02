import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { baseName, imageName } from "../server/compute/policy";
import { claimImage, finishRun, isImageReady, markReady, releaseImages } from "../server/compute/store";
import { missingSettings } from "../server/compute/target";
import { useDb } from "../server/db/index";
import { images, runs, workspaces } from "../server/db/schema";

beforeAll(() => {
  process.env.PGLITE_DIR = "memory://";
  delete process.env.DATABASE_URL;
});
afterEach(() => vi.unstubAllEnvs());

describe("snapshot names", () => {
  // @lat: [[tests#Tests#Snapshots#Names follow the contents]]
  it("depends on the workspace, its packages and its plugins, and not on their order", () => {
    const [a, b] = [{ name: "Pufferfish", version: "3.0.0" }, { name: "LunchBox", version: "1.2.3" }];
    const name = (packages: (typeof a)[], id = "mine", sha256s: string[] = []) => imageName("v", { id, packages, plugins: sha256s.map((sha256) => ({ sha256 })) });
    expect(name([a, b])).toBe(name([b, a]));
    expect(name([a])).not.toBe(name([{ ...a, version: "3.0.1" }]));
    expect(name([a])).not.toBe(name([a], "mine", ["abc"]));
    expect(name([a])).not.toBe(name([a], "other"));
    expect(name([])).toBe(baseName("v"));
  });
});

describe("building snapshots", () => {
  const exists = async () => true;
  const gone = async () => null;

  // @lat: [[tests#Tests#Snapshots#Only one run builds]]
  it("lets one run build while others wait, until it is ready", async () => {
    const [first, second] = [randomUUID(), randomUUID()];
    expect(await claimImage("one", first, null, gone)).toBe("mine");
    expect(await claimImage("one", second, null, gone)).toBe("busy");
    expect(await claimImage("one", first, null, gone)).toBe("mine"); // A retried step still owns it.
    await markReady("one", first);
    expect(await claimImage("one", second, null, exists)).toBe("ready");
  });

  // @lat: [[tests#Tests#Snapshots#Used without its base]]
  it("knows whether a snapshot can be used, without claiming it", async () => {
    const run = randomUUID();
    expect(await isImageReady("own", exists)).toBe(false);
    await claimImage("own", run, "ws", gone);
    expect(await isImageReady("own", exists)).toBe(false);
    await markReady("own", run);
    expect(await isImageReady("own", exists)).toBe(true);
    expect(await isImageReady("own", gone)).toBe(false);
  });

  // @lat: [[tests#Tests#Snapshots#Lost snapshots are rebuilt]]
  it("builds again when the snapshot is gone or its builder died", async () => {
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
    await claimImage("two", first, null, gone);
    await markReady("two", first);
    expect(await claimImage("two", second, null, gone)).toBe("mine");
    await (await useDb()).update(images).set({ startedAt: new Date(Date.now() - 2 * 3600_000) });
    expect(await claimImage("two", third, null, gone)).toBe("mine");
  });

  // @lat: [[tests#Tests#Snapshots#Failed builds are cleaned up]]
  it("deletes what a failed run was building, and nothing that is ready", async () => {
    const run = randomUUID();
    await claimImage("done", run, null, gone);
    await markReady("done", run);
    await claimImage("half", run, null, gone);
    const removed: string[] = [];
    await releaseImages(run, async (name) => removed.push(name));
    expect(removed).toEqual(["half"]);
    expect(await claimImage("half", randomUUID(), null, gone)).toBe("mine");
  });
});

// @lat: [[tests#Tests#Runs#Cancelled runs stay cancelled]]
it("doesn't let a late result change a cancelled run", async () => {
  const db = await useDb();
  await db.insert(workspaces).values({ id: "default", name: "Test" });
  const [run] = await db.insert(runs).values({ kind: "solve", workspaceId: "default", status: "cancelled" }).returning();
  await finishRun(run!.id, { status: "succeeded" });
  expect((await db.select().from(runs)).map((row) => row.status)).toEqual(["cancelled"]);
});

// @lat: [[tests#Tests#Runs#Missing settings]]
it("names the settings that a run needs", () => {
  vi.stubEnv("LOCAL_COMPUTE_URL", "");
  vi.stubEnv("CORE_HOUR_BILLING_TOKEN", "");
  vi.stubEnv("BASE_IMAGE", "rhino-base:noble");
  expect(missingSettings()).toEqual(["CORE_HOUR_BILLING_TOKEN", "VERCEL_OIDC_TOKEN"]);
  vi.stubEnv("LOCAL_COMPUTE_URL", "http://localhost:6500");
  expect(missingSettings()).toEqual([]);
});
