import { readFileSync, readdirSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SHARED } from "../server/compute/sandbox";
import { spendByWorkspace } from "../server/compute/usage";
import { type Db, useDb } from "../server/db/index";
import { definitions, files, formerWorkspaces, images, pluginParts, plugins, runs, sandboxes, users, workspaces } from "../server/db/schema";
import { asUser } from "../server/utils/access";
import type { NodePenDocument } from "../shared/nodepen";

vi.stubGlobal("createError", (options: { statusMessage: string }) => new Error(options.statusMessage));

const as = <T>(id: string, work: (db: Db) => Promise<T>) => asUser({ context: { user: { id, email: null, roles: ["student"] } } } as unknown as H3Event, work);
/** Drizzle's own message is the query. Postgres' is in its cause. */
const refusal = (work: Promise<unknown>) => work.then(() => "allowed", (error: Error) => String((error.cause as Error | undefined)?.message ?? error.message));
const document = {} as NodePenDocument;

beforeAll(async () => {
  process.env.PGLITE_DIR = "memory://";
  // A migrated, empty Postgres to try the same on a real server, as an owner that isn't a superuser. Neon's isn't either.
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  const db = await useDb();
  for (const id of ["ann", "bob"]) {
    await db.insert(users).values({ id });
    await db.insert(workspaces).values({ id: `ws-${id}`, name: id, ownerId: id });
    await db.insert(formerWorkspaces).values({ id: `old-${id}`, ownerId: id });
    const [definition] = await db.insert(definitions).values({ name: id, document, workspaceId: `ws-${id}` }).returning();
    await db.insert(runs).values({ kind: "solve", workspaceId: `ws-${id}`, definitionId: definition!.id });
    const [plugin] = await db.insert(plugins).values({ workspaceId: `ws-${id}`, fileName: `${id}.gha`, size: 1 }).returning();
    await db.insert(pluginParts).values({ pluginId: plugin!.id, index: 0, content: Buffer.from(id) });
    await db.insert(images).values({ name: `image-${id}`, runId: definition!.id, workspaceId: `ws-${id}` });
  }
  await db.insert(workspaces).values({ id: "ws-nobody", name: "Without an owner" });
  const box = { region: "iad1", vcpus: 1, memoryMb: 1, activeCpuMs: 1, vercelUsd: 1, rhinoUsd: 0, createdAt: new Date() };
  await db.insert(sandboxes).values(["ws-ann", "old-ann", "ws-bob", "old-bob", SHARED].map((workspaceId) => ({ ...box, name: workspaceId, workspaceId })));
});

describe("row-level security", () => {
  // @lat: [[tests#Tests#Row-level security#A forgotten filter]]
  it("gives a query without any filter only the user's own rows", async () => {
    const seen = await as("ann", async (db) => ({
      users: (await db.select().from(users)).map((row) => row.id),
      workspaces: (await db.select().from(workspaces)).map((row) => row.id),
      former: (await db.select().from(formerWorkspaces)).map((row) => row.id),
      definitions: (await db.select().from(definitions)).map((row) => row.name),
      runs: (await db.select().from(runs)).map((row) => row.workspaceId),
      plugins: (await db.select().from(plugins)).map((row) => row.fileName),
      parts: (await db.select().from(pluginParts)).map((row) => row.content.toString()),
      images: (await db.select().from(images)).map((row) => row.name),
      sandboxes: (await db.select().from(sandboxes)).map((row) => row.name).sort(),
      spend: Object.keys(await spendByWorkspace(["ws-ann", "ws-bob", "old-bob"], "ann", db)),
    }));
    expect(seen).toEqual({
      users: ["ann"], workspaces: ["ws-ann"], former: ["old-ann"], definitions: ["ann"], runs: ["ws-ann"], plugins: ["ann.gha"], parts: ["ann"],
      images: ["image-ann"], sandboxes: [SHARED, "old-ann", "ws-ann"].sort(), spend: ["ws-ann"],
    });
  });

  // @lat: [[tests#Tests#Row-level security#Writing to someone else]]
  it("doesn't change, delete, add or give away what is someone else's", async () => {
    expect(await as("ann", (db) => db.update(definitions).set({ name: "mine" }).where(eq(definitions.name, "bob")).returning())).toEqual([]);
    expect(await as("ann", (db) => db.delete(workspaces).where(eq(workspaces.id, "ws-bob")).returning())).toEqual([]);
    const blocked = /row-level security/;
    expect(await refusal(as("ann", (db) => db.insert(definitions).values({ name: "x", document, workspaceId: "ws-bob" })))).toMatch(blocked);
    expect(await refusal(as("ann", (db) => db.update(definitions).set({ workspaceId: "ws-bob" })))).toMatch(blocked);
    expect(await refusal(as("ann", (db) => db.update(workspaces).set({ ownerId: "bob" })))).toMatch(/permission denied/);
    // Bob's id among Ann's former workspaces would show her his spend.
    expect(await refusal(as("ann", (db) => db.insert(formerWorkspaces).values({ id: "ws-bob", ownerId: "ann" })))).toMatch(blocked);
    // Tables that only the server itself uses.
    expect(await refusal(as("ann", (db) => db.select().from(files)))).toMatch(/permission denied/);
    expect(await refusal(as("ann", (db) => db.delete(sandboxes)))).toMatch(/permission denied/);
  });

  // @lat: [[tests#Tests#Row-level security#The user ends with the transaction]]
  it("leaves nothing of a user on the connection, also after an error and with many at once", async () => {
    const db = await useDb();
    const owner = async () => (await db.select({ role: sql<string>`current_user`, user: sql<string | null>`current_setting('app.user_id', true)`, workspaces: sql`(select count(*) from ${workspaces})`.mapWith(Number) }).from(sql`(select 1) one`))[0]!;
    const names = await Promise.all(Array.from({ length: 40 }, (_, i) => as(i % 2 ? "ann" : "bob", (tx) => tx.select({ name: definitions.name }).from(definitions))));
    names.forEach((rows, i) => expect(rows).toEqual([{ name: i % 2 ? "ann" : "bob" }]));
    await refusal(as("ann", async () => { throw new Error("stop"); }));
    for (const row of await Promise.all(Array.from({ length: 10 }, owner))) {
      expect(row.role).not.toBe("app_user");
      expect(row.user || null).toBeNull();
      expect(row.workspaces).toBe(3);
    }
    expect(await as("nobody", (tx) => tx.select().from(workspaces))).toEqual([]);
  });

  // @lat: [[tests#Tests#Row-level security#No table without it]]
  it("is on for every table, and every route goes through it", async () => {
    const db = await useDb();
    const open = await db.select({ name: sql<string>`relname` }).from(sql`pg_class`).where(sql`relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    expect(open).toEqual([]);
    const routes = readdirSync("server/api", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
    expect(routes.filter((file) => /useDb\(/.test(readFileSync(`server/api/${file}`, "utf8")))).toEqual([]);
  });

  // @lat: [[tests#Tests#Row-level security#Deleting a workspace]]
  it("lets a user delete their own workspace, with what is in it, and keep its spend", async () => {
    await as("bob", async (db) => {
      await db.delete(definitions);
      await db.insert(formerWorkspaces).values({ id: "ws-bob", ownerId: "bob" });
      await db.delete(workspaces).where(eq(workspaces.id, "ws-bob"));
    });
    const db = await useDb();
    expect((await db.select().from(plugins)).map((row) => row.fileName)).toEqual(["ann.gha"]);
    expect((await db.select().from(runs)).map((row) => row.workspaceId)).toEqual(["ws-ann"]);
    expect(await as("bob", (tx) => spendByWorkspace(["ws-bob"], "bob", tx))).toEqual({ "ws-bob": { vercelUsd: 1, rhinoUsd: 0 } });
  });
});
