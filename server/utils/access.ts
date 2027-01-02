// Who is asking, and what is theirs. Definitions, runs and plugins belong to whoever owns their workspace.
import { type SQLWrapper, and, eq, inArray, isNotNull, isNull, ne, not, or, sql } from "drizzle-orm";
import type { H3Event } from "h3";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { type Db, useDb } from "../db/index";
import { type AccessList, appUser, cohorts, courses, definitions, organisations, runs, streams, users, workspaces } from "../db/schema";
import { defaultTemplates } from "../db/templates";
import { check, fgaUrl, listObjects } from "../fga/client";
import { syncedStore } from "../fga/sync";
import { ORGANISATION_TYPES, type OrganisationType, type Role } from "../../shared/roles";

type Account = { id: string; email: string | null };
export type User = Account & { roles: Role[] };
declare module "h3" {
  interface H3EventContext {
    user?: User;
    access?: Promise<Access>;
    /** When the roles in `user`, and with them `access`, were asked for. */
    checkedAt?: number;
  }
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
      if (email) {
        // An address is one person's. Whoever signs in with it has just proved that it's theirs, so another account that
        // still has it, such as one that was deleted in Neon Auth, loses it and keeps the rest. One at a time per address.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`email:${email.toLowerCase()}`}))`);
        await tx.update(users).set({ email: null }).where(and(eq(sql`lower(${users.email})`, email.toLowerCase()), ne(users.id, id)));
      }
      // A second request at the same moment waits here for the first, and then finds the user there.
      const [added] = await tx.insert(users).values({ id }).onConflictDoNothing().returning({ id: users.id });
      await tx.update(users).set({ email, ...(isFirst && { roles: ["admin"] }) }).where(eq(users.id, id));
      if (isFirst) await tx.update(workspaces).set({ ownerId: id, isBuiltIn: false }).where(isNull(workspaces.ownerId));
      if (added) await tx.insert(workspaces).values({ id: crypto.randomUUID(), name: "My workspace", ownerId: id, templateCount: defaultTemplates.gh.length });
    });
    known.add(id);
  }
  return withRoles(account);
}

/** Asked on every request, so that a role that an admin takes away is gone at once. */
async function withRoles({ id, email }: Account): Promise<User> {
  if (isFirstAdmin({ id, email })) return { id, email, roles: ["admin"] };
  const [user] = await (await useDb()).select({ roles: users.roles }).from(users).where(eq(users.id, id));
  return { id, email, roles: user?.roles ?? [] };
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

/** Which kinds of organisation are switched on, by `ORGANISATION_KINDS`. None by default, which leaves only the global one. */
// @lat: [[organisations#Organisations#Switched off]]
export function organisationKinds() {
  const named = (process.env.ORGANISATION_KINDS ?? "").split(",").map((entry) => entry.trim().toLowerCase());
  return (Object.keys(ORGANISATION_TYPES) as OrganisationType[]).filter((type) => named.includes(type));
}
/** Whether what belongs to this organisation, or to none, is there for users now. */
export const isSwitchedOn = (organisationId: SQLWrapper) => sql`(${organisationId} is null or ${organisationId} in (select ${organisations.id} from ${organisations} where ${inArray(organisations.type, organisationKinds())}))`;

/** What belongs to organisations of a kind that is off. Nothing of it is deleted. */
async function switchedOff() {
  if (organisationKinds().length === Object.keys(ORGANISATION_TYPES).length) return new Set<string>();
  const db = await useDb();
  const ofCourse = not(isSwitchedOn(courses.organisationId));
  // One after the other, as they are few and quick.
  const found = [
    await db.select({ id: organisations.id }).from(organisations).where(not(isSwitchedOn(organisations.id))),
    await db.select({ id: workspaces.id }).from(workspaces).where(not(isSwitchedOn(workspaces.organisationId))),
    await db.select({ id: courses.id }).from(courses).where(ofCourse),
    await db.select({ id: cohorts.id }).from(cohorts).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(ofCourse),
    await db.select({ id: streams.id }).from(streams).innerJoin(cohorts, eq(cohorts.id, streams.cohortId)).innerJoin(courses, eq(courses.id, cohorts.courseId)).where(ofCourse),
  ];
  return new Set(found.flat().map((row) => row.id));
}

/** What the user may reach, by the relations of openfga/model.fga. Each list is a setting that Postgres' policies read. */
export type Access = Record<AccessList, string[]>;
const QUESTIONS: Record<AccessList, [relation: string, type: string, table: () => PgTable & { id: AnyPgColumn }]> = {
  organisations_view: ["can_view", "organisation", () => organisations],
  organisations_manage: ["can_manage", "organisation", () => organisations],
  workspaces_use: ["can_use", "workspace", () => workspaces],
  workspaces_manage: ["can_manage", "workspace", () => workspaces],
  courses_edit: ["can_edit", "course", () => courses],
  courses_view: ["can_view", "course", () => courses],
  courses_join: ["can_join", "course", () => courses],
  cohorts_teach: ["can_teach", "cohort", () => cohorts],
  streams_teach: ["can_teach", "stream", () => streams],
};

/** Without accounts there is one user, who may do everything, and no OpenFGA to ask. */
const isAlone = (user: User) => user.id === LOCAL_USER.id;

async function fgaStore() {
  if (!fgaUrl()) throw createError({ statusCode: 503, statusMessage: "Permissions aren't set up yet. Missing: OPENFGA_URL" });
  try {
    return await syncedStore();
  } catch (error) {
    throw unreachable(error);
  }
}
function unreachable(error: unknown) {
  console.error(error);
  return createError({ statusCode: 503, statusMessage: "Couldn't check your permissions. Try again in a moment" });
}

/** A request can last, such as one with a slow upload. What it was told longer ago than this is asked again. */
const MAX_AGE_MS = 2000;

/** Asked once per request, unless that lasts. The answers aren't kept for the next one, so what someone loses is gone at once. */
// @lat: [[organisations#Organisations#One set of rules]]
export function accessOf(event: H3Event): Promise<Access> {
  const isOld = Date.now() - (event.context.checkedAt ??= Date.now()) > MAX_AGE_MS;
  if (isOld) Object.assign(event.context, { checkedAt: Date.now(), access: undefined });
  return (event.context.access ??= (async () => {
    if (isOld) event.context.user = await withRoles(requireUser(event));
    const user = requireUser(event);
    const entries = Object.entries(QUESTIONS) as [AccessList, (typeof QUESTIONS)[AccessList]][];
    // Taken out here, so that the policies don't let any query near it either.
    const off = await switchedOff();
    const shown = (ids: string[]) => ids.filter((id) => !off.has(id));
    if (isAlone(user)) {
      const db = await useDb();
      return Object.fromEntries(await Promise.all(entries.map(async ([list, [, , table]]) => [list, shown((await db.select({ id: table().id }).from(table())).map((row) => String(row.id)))]))) as Access;
    }
    const store = await fgaStore();
    return Object.fromEntries(await Promise.all(entries.map(async ([list, [relation, type]]) => [list, shown(await listObjects(store, `user:${user.id}`, relation, type))]))) as Access;
  })().catch((error) => {
    throw error.statusCode ? error : unreachable(error);
  }));
}

/** For what isn't in those lists, such as `can_add_content` of an organisation. About the user, or about `someone` else. */
export async function isAllowedTo(event: H3Event, relation: string, object: string, someone?: string) {
  const user = requireUser(event);
  if (isAlone(user)) return true;
  const store = await fgaStore();
  return check(store, { user: `user:${someone ?? user.id}`, relation, object }).catch((error) => { throw unreachable(error); });
}

/** After something was added or changed in this request, for which the lists from before are wrong. */
export const forgetAccess = (event: H3Event) => void (event.context.access = undefined);

/**
 * Runs `work` in a transaction in which Postgres itself hides what the user may not reach. The settings end with it, so
 * the connection goes back to the pool as it was. Use only the given `db` inside, and nothing slow: `useDb` and
 * `ownWorkspace` would wait for a second connection, which PGlite doesn't have. `adding` is the id of something that
 * `work` adds, which OpenFGA can't know yet.
 */
// @lat: [[accounts#Accounts#Row-level security]]
export async function asUser<T>(event: H3Event, work: (db: Db) => Promise<T>, adding: Partial<Record<AccessList, string>> = {}): Promise<T> {
  const access = await accessOf(event);
  // Only now, because that may have asked for the roles again.
  const { id, roles } = requireUser(event);
  const lists = (Object.keys(access) as AccessList[]).map((list) => sql`set_config(${`app.${list}`}, ${[...access[list], ...(adding[list] ? [adding[list]] : [])].join(",")}, true)`);
  const result = await (await useDb()).transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${id}, true), set_config('app.roles', ${roles.join(",")}, true), ${sql.join(lists, sql`, `)}, set_config('role', ${appUser.name}, true)`);
    return work(tx);
  });
  if (Object.keys(adding).length) forgetAccess(event);
  return result;
}

/** For an answer that goes on, such as the events of a run: whether `look` still finds something for the user. */
// @lat: [[organisations#Organisations#At once]]
export function stillFinds(event: H3Event, look: (db: Db) => Promise<unknown[]>) {
  let askedAt = Date.now();
  return async () => {
    if (Date.now() - askedAt <= MAX_AGE_MS) return true;
    const found = await asUser(event, look);
    askedAt = Date.now();
    return found.length > 0;
  };
}

/** The workspaces that the user may work in: their own, and those of organisations that they teach or manage. */
// Postgres' policy leaves only those.
// @lat: [[accounts#Accounts#What belongs to whom]]
export const usableWorkspaces = (db: Db) => db.select({ id: workspaces.id }).from(workspaces);

/** Definitions that a user may change: their own, and their work on steps. */
export const editableBy = (db: Db, user: User) => or(and(inArray(definitions.workspaceId, usableWorkspaces(db)), isNull(definitions.learnerId)), eq(definitions.learnerId, user.id));
/** Those and, for an instructor, the work of their students. Postgres' policies hide that of everyone else's. */
export const visibleTo = (db: Db, _user: User) => or(inArray(definitions.workspaceId, usableWorkspaces(db)), isNotNull(definitions.learnerId));
/** Runs in the user's workspaces, of their work on lessons, and of the work of their students. */
export const runsOf = (db: Db, _user: User) =>
  or(inArray(runs.workspaceId, usableWorkspaces(db)), inArray(runs.definitionId, db.select({ id: definitions.id }).from(definitions).where(isNotNull(definitions.learnerId))));

/** A workspace that the user may work in. Any other is as good as missing. */
export async function ownWorkspace(event: H3Event, id: string) {
  const [workspace] = await asUser(event, (db) => db.select({ id: workspaces.id, language: workspaces.language, ownerId: workspaces.ownerId, organisationId: workspaces.organisationId }).from(workspaces).where(eq(workspaces.id, id)));
  if (!workspace) throw notFound("Workspace");
  return workspace;
}

/** One whose settings, plugins and builds are the user's to decide on. */
export async function managedWorkspace(event: H3Event, id: string) {
  const workspace = await ownWorkspace(event, id);
  if (!(await accessOf(event)).workspaces_manage.includes(id)) throw forbidden("Only admins of the organisation can change this workspace");
  return workspace;
}
