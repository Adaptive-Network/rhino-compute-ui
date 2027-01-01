// Who is asking, and what is theirs. Definitions, runs and plugins belong to whoever owns their workspace.
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import { type Db, useDb } from "../db/index";
import { appUser, definitions, runs, users, workspaces } from "../db/schema";
import { defaultTemplates } from "../db/templates";
import type { Role } from "../../shared/roles";

type Account = { id: string; email: string | null };
export type User = Account & { roles: Role[] };
declare module "h3" {
  interface H3EventContext { user?: User }
}

export type AuthSettings = { url: string; secret: string };
/** On your own machine the app works without accounts, and everything belongs to this user. */
export const LOCAL_USER: Account = { id: "local", email: null };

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

/** The first address in the list: always an admin, and what was made before there were accounts goes to them. */
export const isFirstAdmin = ({ id, email }: Account) => id === LOCAL_USER.id || (!!email && allowedEmails()[0] === email.toLowerCase());

const known = new Set<string>();

/** Gives a new user a workspace, and says which roles they have now. Only the first request of a user has more to do. */
// @lat: [[accounts#Accounts#A workspace for each user]]
export async function ensureUser(account: Account): Promise<User> {
  const db = await useDb();
  const { id, email } = account;
  const isFirst = isFirstAdmin(account);
  if (!known.has(id)) {
    await db.transaction(async (tx) => {
      // A second request at the same moment waits here for the first, and then finds the user there.
      const [added] = await tx.insert(users).values({ id }).onConflictDoNothing().returning({ id: users.id });
      await tx.update(users).set({ email, ...(isFirst && { roles: ["admin"] }) }).where(eq(users.id, id));
      if (isFirst) await tx.update(workspaces).set({ ownerId: id, isBuiltIn: false }).where(isNull(workspaces.ownerId));
      if (added) await tx.insert(workspaces).values({ id: crypto.randomUUID(), name: "My workspace", ownerId: id, templateCount: defaultTemplates.gh.length });
    });
    known.add(id);
  }
  if (isFirst) return { ...account, roles: ["admin"] };
  // Asked on every request, so that a role that an admin takes away is gone at once.
  const [user] = await db.select({ roles: users.roles }).from(users).where(eq(users.id, id));
  return { ...account, roles: user?.roles ?? [] };
}

/** Changes someone's roles, as the server itself: `app_user` has no grant for it. Callers check that an admin asks. */
// @lat: [[accounts#Accounts#Roles]]
export async function setRoles(id: string, roles: Role[]) {
  const db = await useDb();
  return db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, id));
    if (user && isFirstAdmin(user)) throw createError({ statusCode: 409, statusMessage: "The first address in ALLOWED_EMAILS is always an admin" });
    if (user) await tx.update(users).set({ roles }).where(eq(users.id, id));
    return !!user;
  });
}

/** Routes call this instead of reading the user themselves, so that one the middleware missed refuses to answer. */
export function requireUser(event: H3Event): User {
  if (!event.context.user) throw createError({ statusCode: 401, statusMessage: "You're signed out. Sign in in another tab, then try again" });
  return event.context.user;
}

/**
 * Runs `work` in a transaction in which Postgres itself hides what isn't the user's. The settings end with it, so the
 * connection goes back to the pool as it was. Use only the given `db` inside, and nothing slow: `useDb` and `ownWorkspace`
 * would wait for a second connection, which PGlite doesn't have.
 */
// @lat: [[accounts#Accounts#Row-level security]]
export async function asUser<T>(event: H3Event, work: (db: Db) => Promise<T>): Promise<T> {
  const { id, roles } = requireUser(event);
  return (await useDb()).transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${id}, true), set_config('app.roles', ${roles.join(",")}, true), set_config('role', ${appUser.name}, true)`);
    return work(tx);
  });
}

/** The ids of a user's workspaces, for `inArray`. */
// @lat: [[accounts#Accounts#What belongs to whom]]
export const ownedBy = (db: Db, user: User) => db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerId, user.id));

/** Definitions that a user may change: their own, and their work on lessons. */
export const editableBy = (db: Db, user: User) => or(and(inArray(definitions.workspaceId, ownedBy(db, user)), isNull(definitions.learnerId)), eq(definitions.learnerId, user.id));
/** Those and, for an instructor, the work of their students, which is in the instructor's workspaces. */
export const visibleTo = (db: Db, user: User) => or(inArray(definitions.workspaceId, ownedBy(db, user)), eq(definitions.learnerId, user.id));
/** Runs in the user's workspaces, and of their work on lessons. */
export const runsOf = (db: Db, user: User) =>
  or(inArray(runs.workspaceId, ownedBy(db, user)), inArray(runs.definitionId, db.select({ id: definitions.id }).from(definitions).where(eq(definitions.learnerId, user.id))));

/** One of the user's workspaces. Someone else's is as good as missing. */
export async function ownWorkspace(event: H3Event, id: string) {
  const [workspace] = await asUser(event, (db) => db.select({ id: workspaces.id, language: workspaces.language, theme: workspaces.theme }).from(workspaces)
    .where(and(eq(workspaces.id, id), eq(workspaces.ownerId, requireUser(event).id))));
  if (!workspace) throw notFound("Workspace");
  return workspace;
}
