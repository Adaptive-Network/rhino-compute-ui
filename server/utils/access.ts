// Who is asking, and what is theirs. Definitions, runs and plugins belong to whoever owns their workspace.
import { and, eq, isNull, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type Db, useDb } from "../db/index";
import { appUser, users, workspaces } from "../db/schema";
import { defaultTemplates } from "../db/templates";

export type User = { id: string; email: string | null };
declare module "h3" {
  interface H3EventContext { user?: User }
}

export type AuthSettings = { url: string; secret: string };
/** On your own machine the app works without accounts, and everything belongs to this user. */
export const LOCAL_USER: User = { id: "local", email: null };

/** Null when the app runs without accounts, which a deployed app refuses to do. */
export function authSettings(): AuthSettings | null {
  const { NEON_AUTH_BASE_URL: url, NEON_AUTH_COOKIE_SECRET: secret } = process.env;
  if (url && secret) return { url, secret };
  const missing = [!url && "NEON_AUTH_BASE_URL", !secret && "NEON_AUTH_COOKIE_SECRET"].filter(Boolean);
  if (process.env.VERCEL || missing.length === 1) throw createError({ statusCode: 503, statusMessage: `Accounts aren't set up yet. Missing: ${missing.join(", ")}` });
  return null;
}

const allowedEmails = () => (process.env.ALLOWED_EMAILS ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);

/** `ALLOWED_EMAILS` has addresses, `@example.com` for everyone there, or `*` for anyone. Empty lets nobody in. */
// @lat: [[accounts#Accounts#Who may sign in]]
export function isAllowed(email: string) {
  const address = email.trim().toLowerCase();
  return allowedEmails().some((entry) => entry === "*" || entry === address || (entry.startsWith("@") && address.endsWith(entry) && address.indexOf("@") === address.length - entry.length));
}

/** The first address in the list. What was made before there were accounts goes to them. */
const isAdmin = ({ id, email }: User) => id === LOCAL_USER.id || (!!email && allowedEmails()[0] === email.toLowerCase());

const known = new Set<string>();

/** Gives a new user a workspace. Only the first request of a user has work to do. */
// @lat: [[accounts#Accounts#A workspace for each user]]
export async function ensureUser(user: User) {
  if (known.has(user.id)) return;
  const db = await useDb();
  await db.transaction(async (tx) => {
    // A second request at the same moment waits here for the first, and then finds the user there.
    const [added] = await tx.insert(users).values({ id: user.id }).onConflictDoNothing().returning({ id: users.id });
    if (isAdmin(user)) await tx.update(workspaces).set({ ownerId: user.id, isBuiltIn: false }).where(isNull(workspaces.ownerId));
    if (added) await tx.insert(workspaces).values({ id: crypto.randomUUID(), name: "My workspace", ownerId: user.id, templateCount: defaultTemplates.gh.length });
  });
  known.add(user.id);
}

/** Routes call this instead of reading the user themselves, so that one the middleware missed refuses to answer. */
export function requireUser(event: H3Event): User {
  if (!event.context.user) throw createError({ statusCode: 401, statusMessage: "You're signed out. Sign in in another tab, then try again" });
  return event.context.user;
}

/**
 * Runs `work` in a transaction in which Postgres itself hides what isn't the user's. Both settings end with it, so the
 * connection goes back to the pool as it was. Use only the given `db` inside, and nothing slow: `useDb` and `ownWorkspace`
 * would wait for a second connection, which PGlite doesn't have.
 */
// @lat: [[accounts#Accounts#Row-level security]]
export async function asUser<T>(event: H3Event, work: (db: Db) => Promise<T>): Promise<T> {
  const { id } = requireUser(event);
  return (await useDb()).transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${id}, true), set_config('role', ${appUser.name}, true)`);
    return work(tx);
  });
}

/** The ids of a user's workspaces, for `inArray`. */
// @lat: [[accounts#Accounts#What belongs to whom]]
export const ownedBy = (db: Db, user: User) => db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerId, user.id));

/** One of the user's workspaces. Someone else's is as good as missing. */
export async function ownWorkspace(event: H3Event, id: string) {
  const [workspace] = await asUser(event, (db) => db.select({ id: workspaces.id, language: workspaces.language, theme: workspaces.theme }).from(workspaces)
    .where(and(eq(workspaces.id, id), eq(workspaces.ownerId, requireUser(event).id))));
  if (!workspace) throw notFound("Workspace");
  return workspace;
}
