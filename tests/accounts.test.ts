import { readFileSync, readdirSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { useDb } from "../server/db/index";
import { users, workspaces } from "../server/db/schema";
import type { H3Event } from "h3";
import { LOCAL_USER, asUser, authSettings, ensureUser, isAllowed, usableWorkspaces } from "../server/utils/access";
import { toTheme } from "../server/utils/input";
import { appVariables, colorsOf, contrast, nestedVariables } from "../shared/themes";

// Nitro provides this one everywhere on the server.
vi.stubGlobal("createError", (options: { statusMessage: string }) => Object.assign(new Error(options.statusMessage), options));
beforeAll(() => {
  process.env.PGLITE_DIR = "memory://";
  delete process.env.DATABASE_URL;
});
afterEach(() => vi.unstubAllEnvs());

// @lat: [[tests#Tests#Accounts#Only listed addresses]]
it("lets in listed addresses and domains, and nobody without a list", () => {
  const allowed = (list: string, email: string) => {
    vi.stubEnv("ALLOWED_EMAILS", list);
    return isAllowed(email);
  };
  expect(allowed("", "a@example.com")).toBe(false);
  expect(allowed(" A@Example.com , b@example.com", "a@example.COM")).toBe(true);
  expect(allowed("a@example.com", "aa@example.com")).toBe(false);
  expect(allowed("@example.com", "x@example.com")).toBe(true);
  expect(allowed("@example.com", "x@sub.example.com")).toBe(false);
  expect(allowed("@example.com", "x@evil.com@example.com")).toBe(false);
  expect(allowed("*", "x@anywhere.org")).toBe(true);
});

// @lat: [[tests#Tests#Accounts#No accounts, no deployment]]
it("runs without accounts only on your own machine", () => {
  vi.stubEnv("NEON_AUTH_BASE_URL", "");
  vi.stubEnv("NEON_AUTH_COOKIE_SECRET", "");
  vi.stubEnv("VERCEL", "");
  expect(authSettings()).toBeNull();
  vi.stubEnv("VERCEL", "1");
  expect(() => authSettings()).toThrow("NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("NEON_AUTH_BASE_URL", "https://auth.example.com");
  expect(() => authSettings()).toThrow("NEON_AUTH_COOKIE_SECRET");
});

// @lat: [[tests#Tests#Accounts#One workspace at first sign-in]]
it("gives each user a workspace once, and the admin what was there before", async () => {
  vi.stubEnv("ALLOWED_EMAILS", "admin@example.com,*");
  const db = await useDb();
  await db.insert(workspaces).values({ id: "old", name: "Old", isBuiltIn: true });
  const [guest, admin] = [{ id: "guest", email: "guest@example.com" }, { id: "admin", email: "Admin@example.com" }];
  const names = async (user: typeof guest) => (await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.ownerId, user.id))).map((row) => row.name).sort();
  await Promise.all([ensureUser(guest), ensureUser(guest), ensureUser(guest)]);
  expect(await names(guest)).toEqual(["My workspace"]);
  await ensureUser(admin);
  expect(await names(admin)).toEqual(["My workspace", "Old"]);
  const reachable = async (user: { id: string; email: string | null }) => (await asUser({ context: { user: { ...user, roles: [] } } } as unknown as H3Event, (tx) => usableWorkspaces(tx))).length;
  expect(await reachable(guest)).toBe(1);
  await ensureUser(LOCAL_USER);
  // Who works alone on their own machine reaches everything there, without OpenFGA.
  vi.stubEnv("OPENFGA_URL", "");
  expect(await reachable(LOCAL_USER)).toBe(4);
  await expect(reachable(guest)).rejects.toThrow("OPENFGA_URL");
});

// @lat: [[tests#Tests#Accounts#One account per address]]
it("gives an address to who signed in with it last, also where a database has it twice", async () => {
  vi.stubEnv("ALLOWED_EMAILS", "*");
  const db = await useDb();
  const emailOf = async (id: string) => (await db.select({ email: users.email }).from(users).where(eq(users.id, id)))[0]?.email;
  await ensureUser({ id: "before", email: "Sam@example.com" });
  await Promise.all([ensureUser({ id: "after", email: "sam@example.com" }), ensureUser({ id: "after", email: "sam@example.com" })]);
  expect([await emailOf("before"), await emailOf("after")]).toEqual([null, "sam@example.com"]);
  await expect(db.update(users).set({ email: "SAM@example.com" }).where(eq(users.id, "before"))).rejects.toThrow();

  // The same migration again, on a database that has duplicates.
  await db.execute(sql`drop index "users_email_unique"`);
  await db.insert(users).values([
    { id: "twice-old", email: "Kim@example.com", createdAt: new Date("2026-01-01") },
    { id: "twice-new", email: "kim@example.com", createdAt: new Date("2026-01-02") },
    { id: "nameless", email: null },
  ]);
  const migration = readFileSync("server/db/migrations/0018_one_account_per_address.sql", "utf8");
  await db.transaction(async (tx) => { for (const statement of migration.split("--> statement-breakpoint")) await tx.execute(sql.raw(statement)); });
  expect([await emailOf("twice-old"), await emailOf("twice-new"), await emailOf("after")]).toEqual([null, "kim@example.com", "sam@example.com"]);
  await expect(db.insert(users).values({ id: "third", email: "KIM@example.com" })).rejects.toThrow();
});

// @lat: [[tests#Tests#Accounts#Every route asks whose it is]]
it("has no route that answers without looking at the user", () => {
  const open = ["auth/code.post.ts", "auth/sign-in.post.ts", "auth/sign-out.post.ts", "beta/index.get.ts", "clean-up.get.ts", "join/[code].get.ts", "library/[id].get.ts", "library/index.get.ts", "status.get.ts", "stripe/webhook.post.ts"];
  const routes = readdirSync("server/api", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
  const careless = routes.filter((file) => !/(requireUser|ownWorkspace|managedWorkspace|taughtCourse|taughtStep|openStep)\(event/.test(readFileSync(`server/api/${file}`, "utf8")));
  expect(careless.map((file) => file.replaceAll("\\", "/")).sort()).toEqual(open);
});

// @lat: [[tests#Tests#Accounts#Own themes]]
it("puts a user's colours on top of a preset, and accepts nothing but colours", () => {
  const theme = toTheme({ preset: "indigo", light: { buttons: "#000000", canvas: "#ffffff" }, corners: 12 });
  const app = appVariables(theme, false)!;
  expect(app).toMatchObject({ "--np-canvas": "#ffffff", "--np-ink": "#312e81", "--button-ink": "#ffffff", "--card-radius": "12px" });
  // Dark colours stay those of the preset.
  expect(colorsOf(theme, true)).toEqual(colorsOf({ preset: "indigo" }, true));
  expect(appVariables({ preset: "default" }, true)).toBeNull();
  expect(colorsOf({ preset: "default", light: { panels: "#123456" } }, false).nodes).toBe("#123456");
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
  for (const bad of [{ preset: "nope" }, { preset: "clay", light: { canvas: "red;}" } }, { preset: "clay", light: { other: "#000000" } }, { preset: "clay", corners: 99 }]) expect(() => toTheme(bad)).toThrow();
});

// @lat: [[tests#Tests#Accounts#Themes inside themes]]
it("shows a theme inside another one without the outer one's colours", () => {
  const indigo = nestedVariables({ preset: "indigo" }, false);
  const plain = nestedVariables({ preset: "default" }, false);
  expect(indigo["--np-node-fill"]).toBe("#fde68a");
  expect(plain["--np-node-fill"]).toBe("initial");
  expect(Object.keys(plain)).toEqual(expect.arrayContaining(Object.keys(indigo)));
});
