import { type SQL, sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, bigserial, boolean, check, customType, doublePrecision, index, integer, jsonb, pgPolicy, pgRole, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Instruction } from "@adaptive-network/nodepen-core";
import { DEFAULT_DAILY_RUNS } from "../../shared/courses.ts";
import type { CreditKind, PaymentStatus } from "../../shared/credit.ts";
import type { LibraryTemplate, NodePenDocument, NodeTemplate } from "../../shared/nodepen.ts";
import type { Theme } from "../../shared/themes.ts";
import { FIRST_ROLES, type OrganisationRole, type OrganisationType, type Role } from "../../shared/roles.ts";
import type { ComponentFilter, Package, RunKind, RunStatus, RunTimings } from "../../shared/runs.ts";

/** The settings of a transaction that hold ids, see `accessOf` in server/utils/access.ts. */
export type AccessList = "organisations_view" | "organisations_manage" | "workspaces_use" | "workspaces_manage" | "courses_edit" | "courses_view" | "courses_join" | "cohorts_teach" | "streams_teach";

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp({ withTimezone: true }).notNull().defaultNow();

/**
 * What the server becomes while it works for a user, see `asUser` in server/utils/access.ts. It can't sign in, and is
 * made in the migration, which also grants what it may do. A new table needs both a policy here and a grant there.
 */
// @lat: [[accounts#Accounts#Row-level security]]
export const appUser = pgRole("app_user").existing();

/** The user of this transaction. In a subquery, so that Postgres looks it up once and not for every row. */
const me = sql.raw("(select current_setting('app.user_id', true))");
/**
 * What OpenFGA said the user may reach, for this transaction. The rules are only in openfga/model.fga, and Postgres
 * holds every query to their outcome.
 */
export const allowed = (list: AccessList) => sql.raw(`(select unnest(string_to_array(current_setting('app.${list}', true), ',')${list.startsWith("workspaces") ? "" : "::uuid[]"}))`);
const myWorkspaces = allowed("workspaces_use");
const myFormerWorkspaces = sql`(select "id" from "former_workspaces" where "owner_id" = ${me})`;

/** Reads and writes only what is the user's own. */
const own = (rule: SQL) => pgPolicy("own", { for: "all", to: appUser, using: rule, withCheck: rule });
const readable = (rule: SQL) => pgPolicy("readable", { for: "select", to: appUser, using: rule });
/** Builds and storage of the workspaces that the user made, deleted ones included, and of the base snapshot that everyone shares. */
const ofMySpace = (workspaceId: AnyPgColumn) => sql`(${workspaceId} in (select "id" from "workspaces" where "owner_id" = ${me}) or ${workspaceId} in ${myFormerWorkspaces} or ${workspaceId} = '_shared')`;

const hasRole = (role: Role) => sql.raw(`(select '${role}' = any(string_to_array(current_setting('app.roles', true), ',')))`);
/** The rows of `courses` that the user may change. */
const taughtCourses = allowed("courses_edit");
/** Cohorts that the user teaches in a course that they may not change. */
const taughtCohorts = allowed("cohorts_teach");
/** Streams that they are the tutor of. */
const taughtStreams = allowed("streams_teach");
/** Enrolments of students in those. */
const inMyClass = sql`("cohort_id" in ${taughtCohorts} or "stream_id" in ${taughtStreams})`;
const taughtStudents = sql`(select "user_id" from "enrolments" where "course_id" in ${taughtCourses} or ${inMyClass})`;
/** Which students that is, in which course. */
const ofMyStudent = (userId: AnyPgColumn, stepId: AnyPgColumn) => sql`(${userId}, "course_of_step"(${stepId})) in (select "user_id", "course_id" from "enrolments" where ${inMyClass})`;
const myMembers = sql`(select "user_id" from "members" where "organisation_id" in ${allowed("organisations_manage")})`;

/** Students' work that the user can see, as the policies of `definitions` say. Nobody comments on other definitions. */
const ofVisibleWork = (definitionId: AnyPgColumn) => sql`${definitionId} in (select "id" from "definitions" where "learner_id" is not null)`;

/** What only the app knows about a user, and their address, so that a list of people needs nothing from Neon Auth. */
export const users = pgTable("users", {
  /** Of the user in Neon Auth, or `local`. */
  id: text().primaryKey(),
  email: text(),
  /** `app_user` has no grant to change these, so no query of a user can raise their own. See `setRoles`. */
  roles: text().array().$type<Role[]>().notNull().default(FIRST_ROLES),
  theme: jsonb().$type<Theme>().notNull().default({ preset: "default" }),
  createdAt,
}, (table) => [uniqueIndex("users_email_unique").on(sql`lower(${table.email})`), own(sql`${table.id} = ${me}`), pgPolicy("taught", { for: "select", to: appUser, using: sql`${hasRole("admin")} or ${table.id} in ${taughtStudents} or ${table.id} in ${myMembers} or ${table.id} in (select "user_id" from "cohort_instructors") or ${table.id} in (select "tutor_id" from "streams" where "cohort_id" in ${taughtCohorts} or "course_of_cohort"("cohort_id") in ${taughtCourses})` })]);

/** A school or office, whose members share workspaces and courses. Only the server itself changes these three tables. */
// @lat: [[organisations#Organisations]]
export const organisations = pgTable("organisations", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  /** What it can use: only a teaching institution has streams. An admin of the app decides. */
  type: text().$type<OrganisationType>().notNull().default("business"),
  createdAt,
}, (table) => [readable(sql`${table.id} in ${allowed("organisations_view")}`)]);

export const members = pgTable("members", {
  organisationId: uuid().notNull().references(() => organisations.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => users.id),
  roles: text().array().$type<OrganisationRole[]>().notNull(),
  createdAt,
}, (table) => [
  primaryKey({ columns: [table.organisationId, table.userId] }),
  index().on(table.userId),
  readable(sql`${table.userId} = ${me} or ${table.organisationId} in ${allowed("organisations_manage")}`),
]);

/** Open until the person with this address accepts or declines it. */
export const invitations = pgTable("invitations", {
  id: uuid().primaryKey().defaultRandom(),
  organisationId: uuid().notNull().references(() => organisations.id, { onDelete: "cascade" }),
  /** In lower case. */
  email: text().notNull(),
  roles: text().array().$type<OrganisationRole[]>().notNull(),
  invitedBy: text().notNull().references(() => users.id),
  createdAt,
}, (table) => [
  unique().on(table.organisationId, table.email),
  readable(sql`${table.organisationId} in ${allowed("organisations_manage")} or ${table.email} = (select lower("email") from "users" where "id" = ${me})`),
]);

/** Changes that OpenFGA hasn't heard of yet, in order. Triggers add them, see the migration. Only for the server itself. */
// @lat: [[organisations#Organisations#Keeping OpenFGA in step]]
export const fgaChanges = pgTable("fga_changes", {
  id: bigserial({ mode: "number" }).primaryKey(),
  isDelete: boolean().notNull(),
  user: text().notNull(),
  relation: text().notNull(),
  object: text().notNull(),
}).enableRLS();

/** Where OpenFGA keeps each version of the model. An older deployment goes on with its own. */
export const fgaModels = pgTable("fga_models", {
  /** Of openfga/model.json. */
  hash: text().primaryKey(),
  storeId: text().notNull(),
  modelId: text().notNull(),
  createdAt,
}).enableRLS();

/** Grasshopper with a choice of plugins: what the editor offers, and what the sandbox of a run has installed. */
export const workspaces = pgTable("workspaces", {
  id: text().primaryKey(),
  /** Who made it, and who pays for its builds and storage. Empty for what was made before there were accounts, until the admin signs in. */
  ownerId: text().references(() => users.id),
  /** Whose members share it. Without one it is its owner's alone. */
  organisationId: uuid().references(() => organisations.id),
  name: text().notNull(),
  description: text().notNull().default(""),
  /** `gh` is Grasshopper 1. Grasshopper 2 (`ghz`) definitions can be edited, but the converter can't run them. */
  language: text().$type<"gh" | "ghz">().notNull().default("gh"),
  packages: jsonb().$type<Package[]>().notNull().default([]),
  componentFilter: text().$type<ComponentFilter>().notNull().default("all"),
  /** Not used any more: everyone sees their own theme. Drop it once no deployed version reads it. */
  theme: text().notNull().default("user"),
  /** A list to use instead of Grasshopper's default components. */
  ownTemplates: jsonb().$type<NodeTemplate[]>(),
  /** Every component that Grasshopper had loaded in the last build, before any filter. */
  library: jsonb().$type<LibraryTemplate[]>(),
  /** The snapshot that `library` was read from, so an old one can be told from a current one. */
  libraryImage: text(),
  /** How many components the editor shows. Kept here because the lists are large. */
  templateCount: integer().notNull().default(0),
  /** Not used any more. It is still here so that an older deployment on the same database keeps working. */
  isBuiltIn: boolean().notNull().default(false),
  createdAt,
  updatedAt,
}, (table) => [
  index().on(table.ownerId),
  index().on(table.organisationId),
  readable(sql`${table.id} in ${myWorkspaces}`),
  pgPolicy("own", { for: "all", to: appUser, using: sql`${table.id} in ${allowed("workspaces_manage")}`, withCheck: sql`${table.id} in ${allowed("workspaces_manage")}` }),
  // On top of that one: builds are on the spend of who made it.
  pgPolicy("maker", { as: "restrictive", for: "insert", to: appUser, withCheck: sql`${table.ownerId} = ${me}` }),
]);

/** Whose a deleted workspace was, because what it cost still counts. */
export const formerWorkspaces = pgTable("former_workspaces", {
  id: text().primaryKey(),
  ownerId: text().notNull().references(() => users.id),
}, (table) => [
  readable(sql`${table.ownerId} = ${me}`),
  // Its id opens spend to the owner that it names, so that has to be the one it had until now.
  pgPolicy("addable", { for: "insert", to: appUser, withCheck: sql`(${table.id}, ${table.ownerId}) in (select "id", "owner_id" from "workspaces" where "id" in ${allowed("workspaces_manage")})` }),
]);

const bytes = customType<{ data: Buffer; driverData: Uint8Array }>({ dataType: () => "bytea", fromDriver: (value) => Buffer.from(value) });

/** An uploaded plugin, for packages that Yak doesn't have. */
export const plugins = pgTable("plugins", {
  id: uuid().primaryKey().defaultRandom(),
  workspaceId: text().notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  fileName: text().notNull(),
  size: integer().notNull(),
  /** Set once every part has arrived and the file was checked. */
  sha256: text(),
  createdAt,
}, (table) => [readable(sql`${table.workspaceId} in ${myWorkspaces}`), pgPolicy("own", { for: "all", to: appUser, using: sql`${table.workspaceId} in ${allowed("workspaces_manage")}`, withCheck: sql`${table.workspaceId} in ${allowed("workspaces_manage")}` })]);

/** An upload that is still arriving: in parts, because Vercel takes at most 4.5 MB in one request. */
export const pluginParts = pgTable("plugin_parts", {
  pluginId: uuid().notNull().references(() => plugins.id, { onDelete: "cascade" }),
  index: integer().notNull(),
  content: bytes().notNull(),
}, (table) => [primaryKey({ columns: [table.pluginId, table.index] }), own(sql`${table.pluginId} in (select "id" from "plugins" where "workspace_id" in ${allowed("workspaces_manage")})`)]);

export const definitions = pgTable("definitions", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  document: jsonb().$type<NodePenDocument>().notNull(),
  workspaceId: text().notNull().references(() => workspaces.id),
  /** Not used any more: there is one editor. Drop it with the next migration. */
  editorVersion: text().notNull().$default(() => "vue"),
  /** Goes up with every save, so that a second tab can't silently overwrite the first. */
  revision: integer().notNull().default(1),
  /** Set for a student's work on a step. It stays in the instructor's workspace, which has the plugins. */
  stepId: uuid().references((): AnyPgColumn => steps.id, { onDelete: "cascade" }),
  learnerId: text().references(() => users.id),
  createdAt,
  updatedAt,
}, (table) => [
  unique().on(table.stepId, table.learnerId),
  // Work of students is there for who teaches their course, and not for everyone who shares the workspace. Through a
  // function, because the policies of steps look at definitions, and Postgres refuses a circle.
  own(sql`${table.workspaceId} in ${myWorkspaces} and (${table.learnerId} is null or "course_of_step"(${table.stepId}) in ${taughtCourses})`),
  // Only the server itself adds these, see `startWork` in server/utils/courses.ts.
  pgPolicy("cohort reads", { for: "select", to: appUser, using: ofMyStudent(table.learnerId, table.stepId) }),
  pgPolicy("learner reads", { for: "select", to: appUser, using: sql`${table.learnerId} = ${me}` }),
  pgPolicy("learner saves", { for: "update", to: appUser, using: sql`${table.learnerId} = ${me}`, withCheck: sql`${table.learnerId} = ${me}` }),
]);

export const courses = pgTable("courses", {
  id: uuid().primaryKey().defaultRandom(),
  instructorId: text().notNull().references(() => users.id),
  /** Whose members it is for. Without one, it is for everyone in the app. */
  organisationId: uuid().references(() => organisations.id),
  title: text().notNull(),
  description: text().notNull().default(""),
  /** Students only see published courses. */
  isPublished: boolean().notNull().default(false),
  /** Whether students can join on their own. Outside an organisation, the course is then in the public library. Otherwise they need an invitation. */
  isOpen: boolean().notNull().default(true),
  /** Of the link that lets people register and join. Without it, there is none. */
  joinCode: text().unique(),
  /** Whether it is taught in cohorts. They are extra work that most courses don't need. */
  hasCohorts: boolean().notNull().default(false),
  /** How many runs a student can start here in a day, because someone pays for each. */
  dailyRuns: integer().notNull().default(DEFAULT_DAILY_RUNS),
  /** How many runs each new student gets with the course, on the spend of its instructor. Without it, students pay for all of theirs. */
  includedRuns: integer(),
  createdAt,
  updatedAt,
}, (table) => [index().on(table.instructorId), index().on(table.organisationId),
  own(sql`${table.id} in ${taughtCourses}`),
  readable(sql`${table.id} in ${allowed("courses_view")}`),
  pgPolicy("maker", { as: "restrictive", for: "insert", to: appUser, withCheck: sql`${table.instructorId} = ${me}` }),
]);

const taughtLessons = sql`(select "id" from "lessons" where "course_id" in ${taughtCourses})`;
const isMineOrNone = (definitionId: AnyPgColumn) => sql`(${definitionId} is null or ${definitionId} in (select "id" from "definitions" where "workspace_id" in ${myWorkspaces}))`;

// A course has chapters, they have lessons, and those have steps. A lesson can also stand between the chapters.

const viewedCourses = allowed("courses_view");
const viewedLessons = sql`(select "id" from "lessons" where "course_id" in ${viewedCourses})`;

export const chapters = pgTable("chapters", {
  id: uuid().primaryKey().defaultRandom(),
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  /** Among the other chapters and the lessons without one. */
  position: integer().notNull(),
  title: text().notNull(),
  createdAt,
}, (table) => [index().on(table.courseId, table.position), own(sql`${table.courseId} in ${taughtCourses}`), readable(sql`${table.courseId} in ${viewedCourses}`)]);

export const lessons = pgTable("lessons", {
  id: uuid().primaryKey().defaultRandom(),
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  chapterId: uuid().references(() => chapters.id, { onDelete: "set null" }),
  /** Within its chapter, or among the chapters. */
  position: integer().notNull(),
  title: text().notNull(),
  createdAt,
}, (table) => [
  index().on(table.courseId, table.position),
  pgPolicy("own", {
    for: "all", to: appUser, using: sql`${table.courseId} in ${taughtCourses}`,
    withCheck: sql`${table.courseId} in ${taughtCourses} and (${table.chapterId} is null or (${table.chapterId}, ${table.courseId}) in (select "id", "course_id" from "chapters"))`,
  }),
  readable(sql`${table.courseId} in ${viewedCourses}`),
]);

/** Where students work. */
export const steps = pgTable("steps", {
  id: uuid().primaryKey().defaultRandom(),
  lessonId: uuid().notNull().references(() => lessons.id, { onDelete: "cascade" }),
  position: integer().notNull(),
  title: text().notNull(),
  /** Markdown. */
  content: text().notNull().default(""),
  /** The definition of the instructor that students start from. Its workspace is the step's. Without it, there is no editor. */
  definitionId: uuid().references((): AnyPgColumn => definitions.id),
  /** The instructor's finished version, which students never see. They get the components of both. */
  solutionId: uuid().references((): AnyPgColumn => definitions.id),
  /** What the editor shows students how to do, in this order. They name nodes of the starting definition by id. */
  instructions: jsonb().$type<Instruction[]>().notNull().default([]),
  /** Whether the step can only be done after a run that succeeded. */
  needsRun: boolean().notNull().default(false),
  createdAt,
  updatedAt,
}, (table) => [
  index().on(table.lessonId, table.position),
  // Students work in the workspace of the starting definition, and get the components of both, so neither can be someone else's.
  pgPolicy("own", {
    for: "all", to: appUser, using: sql`${table.lessonId} in ${taughtLessons}`,
    withCheck: sql`${table.lessonId} in ${taughtLessons} and (${hasRole("admin")} or (${isMineOrNone(table.definitionId)} and ${isMineOrNone(table.solutionId)}))`,
  }),
  readable(sql`${table.lessonId} in ${viewedLessons}`),
]);

/** One run of a course, such as a term. Only the server itself changes these four tables, see server/utils/cohorts.ts. */
// @lat: [[cohorts#Cohorts]]
export const cohorts = pgTable("cohorts", {
  id: uuid().primaryKey().defaultRandom(),
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  name: text().notNull(),
  /** Steps open from here. Without it, at once. */
  startsAt: timestamp({ withTimezone: true }),
  /** From here on, its students can't start runs. */
  endsAt: timestamp({ withTimezone: true }),
  /** Of the link that lets people join. Without it, there is none. */
  joinCode: text().unique(),
  createdAt,
}, (table) => [
  index().on(table.courseId),
  readable(sql`${table.courseId} in ${taughtCourses} or ${table.id} in ${taughtCohorts} or ${table.id} in (select "cohort_id" from "enrolments" where "user_id" = ${me}) or ${table.id} in (select "cohort_id" from "streams")`),
]);

/** Who teaches a cohort besides those who can change the course. */
export const cohortInstructors = pgTable("cohort_instructors", {
  cohortId: uuid().notNull().references(() => cohorts.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => users.id),
  createdAt,
}, (table) => [
  primaryKey({ columns: [table.cohortId, table.userId] }),
  index().on(table.userId),
  readable(sql`${table.cohortId} in ${taughtCohorts} or ${table.cohortId} in (select "id" from "cohorts" where "course_id" in ${taughtCourses})`),
]);

/** A group of a cohort's students with one tutor, who sees only them. */
// @lat: [[cohorts#Cohorts#Streams]]
export const streams = pgTable("streams", {
  id: uuid().primaryKey().defaultRandom(),
  cohortId: uuid().notNull().references(() => cohorts.id, { onDelete: "cascade" }),
  name: text().notNull(),
  tutorId: text().notNull().references(() => users.id),
  createdAt,
}, (table) => [
  unique().on(table.cohortId, table.name),
  index().on(table.tutorId),
  // Through a function, because the policy of cohorts looks at streams, and Postgres refuses a circle.
  readable(sql`${table.id} in ${taughtStreams} or ${table.cohortId} in ${taughtCohorts} or "course_of_cohort"(${table.cohortId}) in ${taughtCourses} or ${table.id} in (select "stream_id" from "enrolments" where "user_id" = ${me})`),
]);

/** The class list: who may join a cohort. Whether they did is in `enrolments`. */
// @lat: [[cohorts#Cohorts#Class list]]
export const classList = pgTable("class_list", {
  cohortId: uuid().notNull().references(() => cohorts.id, { onDelete: "cascade" }),
  /** In lower case. */
  email: text().notNull(),
  name: text().notNull().default(""),
  streamId: uuid().references(() => streams.id, { onDelete: "set null" }),
  createdAt,
}, (table) => [
  primaryKey({ columns: [table.cohortId, table.email] }),
  index().on(table.email),
  index().on(table.streamId),
  readable(sql`${table.streamId} in ${taughtStreams} or ${table.cohortId} in ${taughtCohorts} or ${table.cohortId} in (select "id" from "cohorts" where "course_id" in ${taughtCourses})`),
]);

/** Who takes which course. */
export const enrolments = pgTable("enrolments", {
  courseId: uuid().notNull().references(() => courses.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => users.id),
  /** The cohort that they take it in, if any. */
  cohortId: uuid().references(() => cohorts.id, { onDelete: "set null" }),
  /** They keep the course when it isn't open to everyone, because they came by its link or were in it before. Only the server itself sets this. */
  isInvited: boolean().notNull().default(false),
  /** The same as on the class list, here for the policies. See `syncStreams` in server/utils/cohorts.ts. */
  streamId: uuid().references(() => streams.id, { onDelete: "set null" }),
  /** The runs that they got with the course. Their own copy, so that a change to the course takes nothing away. */
  includedRuns: integer(),
  createdAt,
}, (table) => [
  primaryKey({ columns: [table.courseId, table.userId] }),
  index().on(table.userId),
  index().on(table.cohortId),
  index().on(table.streamId),
  pgPolicy("own", { for: "all", to: appUser, using: sql`${table.userId} = ${me}`, withCheck: sql`${table.userId} = ${me} and ${table.courseId} in ${allowed("courses_join")} and ${table.cohortId} is null and not ${table.isInvited} and ${table.streamId} is null and (${table.includedRuns} is null or (${table.courseId}, ${table.includedRuns}) in (select "id", "included_runs" from "courses"))` }),
  pgPolicy("taught", { for: "select", to: appUser, using: sql`${table.courseId} in ${taughtCourses} or ${table.cohortId} in ${taughtCohorts} or ${table.streamId} in ${taughtStreams}` }),
]);

/** A step that a student has opened, and when they finished it. */
export const progress = pgTable("progress", {
  stepId: uuid().notNull().references(() => steps.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => users.id),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp({ withTimezone: true }),
  /** How long the student worked on it until it was done, without the time that they were away. */
  activeSeconds: integer().notNull().default(0),
  /** When they last worked on it. */
  activeAt: timestamp({ withTimezone: true }),
}, (table) => [
  primaryKey({ columns: [table.stepId, table.userId] }),
  pgPolicy("own", {
    for: "all", to: appUser, using: sql`${table.userId} = ${me}`,
    withCheck: sql`${table.userId} = ${me} and ${table.stepId} in (select "id" from "steps" where "lesson_id" in (select "id" from "lessons" where "course_id" in (select "course_id" from "enrolments" where "user_id" = ${me})))`,
  }),
  pgPolicy("taught", { for: "select", to: appUser, using: sql`${table.stepId} in (select "id" from "steps" where "lesson_id" in ${taughtLessons}) or ${ofMyStudent(table.userId, table.stepId)}` }),
]);

/** What an instructor and a student say about the student's work. It is about nodes and not places, since nodes move. */
// @lat: [[live#Live sessions#Comments]]
export const comments = pgTable("comments", {
  id: uuid().primaryKey().defaultRandom(),
  definitionId: uuid().notNull().references(() => definitions.id, { onDelete: "cascade" }),
  /** The comment that this answers. An answer has no nodes, and can't be resolved on its own. */
  parentId: uuid().references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
  authorId: text().notNull().references(() => users.id),
  text: text().notNull(),
  /** Empty for a comment on the whole script. */
  nodeIds: text().array().notNull().default([]),
  resolvedAt: timestamp({ withTimezone: true }),
  createdAt,
  updatedAt,
}, (table) => [
  index().on(table.definitionId, table.createdAt),
  // The policies of definitions decide whose work this is: the student's, and for who teaches the course.
  readable(ofVisibleWork(table.definitionId)),
  pgPolicy("author", { for: "insert", to: appUser, withCheck: sql`${table.authorId} = ${me} and ${ofVisibleWork(table.definitionId)}` }),
  // Both can resolve it. The grant leaves out the text, so nobody changes what someone said.
  pgPolicy("resolve", { for: "update", to: appUser, using: ofVisibleWork(table.definitionId), withCheck: ofVisibleWork(table.definitionId) }),
  pgPolicy("author deletes", { for: "delete", to: appUser, using: sql`${table.authorId} = ${me} and ${ofVisibleWork(table.definitionId)}` }),
]);

/** Who has a student's work open, and what they point at. A row is only worth something while `seenAt` is recent. */
// @lat: [[live#Live sessions#Who is there]]
export const presence = pgTable("presence", {
  definitionId: uuid().notNull().references(() => definitions.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => users.id),
  /** What the others know this person by, instead of their user id. */
  sessionId: uuid().notNull().defaultRandom(),
  nodeIds: text().array().notNull().default([]),
  cursor: jsonb().$type<{ x: number; y: number }>(),
  seenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.definitionId, table.userId] }),
  pgPolicy("own", { for: "all", to: appUser, using: sql`${table.userId} = ${me}`, withCheck: sql`${table.userId} = ${me} and ${ofVisibleWork(table.definitionId)}` }),
  readable(ofVisibleWork(table.definitionId)),
]);

export const runs = pgTable("runs", {
  id: uuid().primaryKey().defaultRandom(),
  kind: text().$type<RunKind>().notNull(),
  status: text().$type<RunStatus>().notNull().default("running"),
  /** The Vercel Workflow run, which has the live events. */
  workflowRunId: text(),
  definitionId: uuid().references(() => definitions.id, { onDelete: "cascade" }),
  workspaceId: text().notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  /** Who started it, and whose spend it is unless there is a payer. Empty for runs from before this was kept, which were all by the workspace's owner. */
  userId: text().references(() => users.id),
  /** The instructor, for a run that came with their course. Decided when the run starts, and never changed. */
  payerId: text().references(() => users.id),
  /** What was run, because the definition may change meanwhile. */
  document: jsonb().$type<NodePenDocument>(),
  revision: integer(),
  /** Whether there is an output.json and a definition.ghx for this run. See server/compute/files.ts. */
  hasOutput: boolean().notNull().default(false),
  hasGhx: boolean().notNull().default(false),
  timings: jsonb().$type<RunTimings>(),
  error: text(),
  createdAt,
  finishedAt: timestamp({ withTimezone: true }),
}, (table) => [index().on(table.definitionId, table.createdAt), index().on(table.createdAt), own(sql`${table.workspaceId} in ${myWorkspaces} and (${table.definitionId} is null or ${table.definitionId} in (select "id" from "definitions"))`),
  // On top of the others: nobody starts a run on someone else's spend, except a student whose course has runs in it.
  // Updates have no grant for these columns.
  pgPolicy("starter", {
    as: "restrictive", for: "insert", to: appUser,
    withCheck: sql`${table.userId} = ${me} and (${table.payerId} is null or (${table.payerId}, (select "course_of_step"("step_id") from "definitions" where "id" = ${table.definitionId} and "learner_id" = ${me})) in (select "instructor_id", "id" from "courses" where "id" in (select "course_id" from "enrolments" where "user_id" = ${me} and "included_runs" is not null)))`,
  }),
  pgPolicy("cohort reads", { for: "select", to: appUser, using: sql`${table.definitionId} in (select "id" from "definitions" where ${sql.raw('("learner_id", "course_of_step"("step_id"))')} in (select "user_id", "course_id" from "enrolments" where ${inMyClass}))` }),
  // A student's work runs in the workspace that it is in, and in no other.
  pgPolicy("learner", {
    for: "all", to: appUser, using: sql`${table.definitionId} in (select "id" from "definitions" where "learner_id" = ${me})`,
    withCheck: sql`(${table.definitionId}, ${table.workspaceId}) in (select "id", "workspace_id" from "definitions" where "learner_id" = ${me})`,
  }),
]);

/** Sandbox snapshots that runs boot from. A row without `readyAt` is a lock: that run is building it now. */
export const images = pgTable("images", {
  name: text().primaryKey(),
  runId: uuid().notNull(),
  /** Whose snapshot it is. The base belongs to none. */
  workspaceId: text(),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  readyAt: timestamp({ withTimezone: true }),
}, (table) => [readable(sql`${table.workspaceId} is null or ${table.workspaceId} in ${myWorkspaces}`)]);

/** What deleted rows left in Blob and Vercel. Triggers add to it, see the migration. Only for the server itself. */
// @lat: [[storage#Storage#Cleaning up]]
export const cleanups = pgTable("cleanups", {
  id: bigserial({ mode: "number" }).primaryKey(),
  /** The path of a file, or the id of a workspace, for its folder and snapshots. */
  kind: text().$type<"file" | "workspace">().notNull(),
  target: text().notNull(),
  /** Not before this: later for files that a run may still write, and for what is being done or has just failed. */
  dueAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  /** Why it failed the last time. */
  error: text(),
  createdAt,
}, (table) => [index().on(table.dueAt)]).enableRLS();

/** Stands in for a blob store while there is none. Only the server itself may read it: no policy means no rows. */
export const files = pgTable("files", {
  path: text().primaryKey(),
  content: bytes().notNull(),
  size: integer().notNull(),
  createdAt,
}).enableRLS();

/**
 * A copy of what Vercel reports, which it only keeps for 14 days. A name is used again when a snapshot is rebuilt.
 * Has no foreign keys, so that spend stays when a workspace or run is deleted.
 */
export const sandboxes = pgTable("sandboxes", {
  name: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull(),
  /** Or `SHARED`, for the base snapshot that every workspace uses. */
  workspaceId: text().notNull(),
  /** Whose spend this is: who started the run, or the instructor whose course it came with. Empty for snapshots and older rows, which are the workspace owner's. */
  userId: text(),
  runId: uuid(),
  region: text().notNull(),
  vcpus: doublePrecision().notNull(),
  memoryMb: integer().notNull(),
  activeCpuMs: integer().notNull(),
  durationMs: integer(),
  /** What this cost at the prices of that time, so that a new price doesn't change old numbers. */
  vercelUsd: doublePrecision().notNull(),
  rhinoUsd: doublePrecision().notNull(),
  /** It has stopped, so its duration won't change any more. */
  isFinal: boolean().notNull().default(false),
}, (table) => [primaryKey({ columns: [table.name, table.createdAt] }), index().on(table.workspaceId, table.createdAt), index().on(table.runId), index().on(table.userId),
  readable(sql`${table.userId} = ${me} or (${table.userId} is null and ${ofMySpace(table.workspaceId)})`)]);

/** When Rhino started in a sandbox. McNeel bills from then until the sandbox stops. Only for the server itself. */
export const rhinoStarts = pgTable("rhino_starts", {
  sandbox: text().primaryKey(),
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

/** Every snapshot there ever was, because Vercel bills for its storage until it is deleted. */
export const snapshots = pgTable("snapshots", {
  id: text().primaryKey(),
  /** The sandbox it was made from. */
  sandbox: text().notNull(),
  workspaceId: text().notNull(),
  sizeBytes: bigint({ mode: "number" }).notNull(),
  createdAt,
  removedAt: timestamp({ withTimezone: true }),
}, (table) => [readable(ofMySpace(table.workspaceId))]);

/** A top-up that someone started at Stripe. Only the server itself changes this and the next table, see server/compute/credit.ts. */
// @lat: [[credit#Credit#Top-ups]]
export const payments = pgTable("payments", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text().notNull().references(() => users.id),
  /** US cents. */
  cents: integer().notNull(),
  /** Paid with real money, and not in Stripe's test mode. */
  isLive: boolean().notNull(),
  status: text().$type<PaymentStatus>().notNull().default("open"),
  /** Of Stripe's checkout page. */
  sessionId: text().unique(),
  /** Of the payment itself, which refunds and disputes name. */
  paymentIntentId: text().unique(),
  createdAt,
  paidAt: timestamp({ withTimezone: true }),
}, (table) => [index().on(table.userId), readable(sql`${table.userId} = ${me}`)]);

/** What was added to and taken from someone's credit. The balance is the sum, and isn't stored. */
// @lat: [[credit#Credit#Balance]]
export const creditEntries = pgTable("credit_entries", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text().notNull().references(() => users.id),
  kind: text().$type<CreditKind>().notNull(),
  /** Millionths of a dollar: positive for what was added. */
  micros: bigint({ mode: "number" }).notNull(),
  /** Credit from test payments is worth nothing once real ones are on, so each has its own balance. */
  isLive: boolean().notNull(),
  /** No foreign key, so that it stays when the run is deleted. */
  runId: uuid(),
  /** What came on top of a run's cost, as it was when the run started. */
  marginPercent: doublePrecision().notNull().default(0),
  /** The run has ended, and `micros` is its cost. Until then it is a hold. */
  isSettled: boolean().notNull().default(true),
  paymentId: uuid().references(() => payments.id),
  createdAt,
}, (table) => [
  index().on(table.userId, table.createdAt),
  // Stripe and the workflow may both say the same thing twice.
  unique().on(table.runId, table.kind),
  unique().on(table.paymentId, table.kind),
  readable(sql`${table.userId} = ${me}`),
]);

/** The beta, as one row: how many people may register without being in `ALLOWED_EMAILS`. With 0 it is closed. Only for the server itself, like the next table. */
// @lat: [[accounts#Accounts#Beta]]
export const beta = pgTable("beta", {
  id: integer().primaryKey().default(1),
  places: integer().notNull().default(0),
}, (table) => [check("one_row", sql`${table.id} = 1`), check("places_positive", sql`${table.places} >= 0`)]).enableRLS();

/** Who registered for the beta, by the address that they proved to be theirs. */
export const betaPeople = pgTable("beta_people", {
  /** In lower case. */
  email: text().primaryKey(),
  createdAt,
  /** An admin took their access away, so they can't register again either. They take no place. */
  isBlocked: boolean().notNull().default(false),
}).enableRLS();
