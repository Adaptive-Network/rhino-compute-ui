import { readFileSync } from "node:fs";
import syntax from "@openfga/syntax-transformer";
import { beforeAll, expect, it } from "vitest";
import model from "../openfga/model.json";
import { type FgaStore, type Tuple, check, createStore, listObjects, writeModel, writeTuples } from "../server/fga/client";

let store: FgaStore;
const tuple = (user: string, relation: string, object: string): Tuple => ({ user: user.includes(":") ? user : `user:${user}`, relation, object });
const may = (user: string, relation: string, object: string) => check(store, tuple(user, relation, object));
/** Who of everyone in these tests has the relation. */
const everyone = ["root", "owner", "admin", "teacher", "colleague", "both", "pupil", "freelancer", "learner", "stranger"];
const who = async (relation: string, object: string) => (await Promise.all(everyone.map(async (user) => ((await may(user, relation, object)) ? user : null)))).filter(Boolean);

beforeAll(async () => {
  const storeId = await createStore("model tests");
  store = { storeId, modelId: await writeModel(storeId, model) };
  await writeTuples(store, [
    tuple("root", "admin", "app:main"),
    tuple("freelancer", "instructor", "app:main"),
    ...["learner", "pupil", "both"].map((user) => tuple(user, "student", "app:main")),

    tuple("app:main", "app", "organisation:school"),
    tuple("owner", "owner", "organisation:school"),
    tuple("admin", "admin", "organisation:school"),
    ...["teacher", "colleague", "both"].map((user) => tuple(user, "instructor", "organisation:school")),
    ...["both", "pupil"].map((user) => tuple(user, "student", "organisation:school")),
    tuple("app:main", "app", "organisation:other"),
    tuple("stranger", "owner", "organisation:other"),

    tuple("organisation:school", "organisation", "workspace:shared"),
    tuple("teacher", "owner", "workspace:own"),

    // A course of the school that is published, one that is a draft, and a published one outside of any organisation.
    ...["course", "draft"].flatMap((id) => [tuple("organisation:school", "organisation", `course:${id}`), tuple("teacher", "teacher", `course:${id}`)]),
    tuple("organisation:school#member", "audience", "course:course"),
    tuple("app:main", "app", "course:open"), tuple("freelancer", "teacher", "course:open"), tuple("user:*", "audience", "course:open"),
  ], []);
});

// @lat: [[tests#Tests#Permissions#The model in use is the one that people read]]
it("has the JSON of the model that people edit", () => {
  expect(model).toEqual(syntax.transformer.transformDSLToJSONObject(readFileSync("openfga/model.fga", "utf8")));
});

// @lat: [[tests#Tests#Permissions#Organisations]]
it("keeps organisations apart, and their admins from the owners", async () => {
  expect(await who("can_view", "organisation:school")).toEqual(["root", "owner", "admin", "teacher", "colleague", "both", "pupil"]);
  expect(await who("can_manage", "organisation:school")).toEqual(["root", "owner", "admin"]);
  expect(await who("can_change_owners", "organisation:school")).toEqual(["root", "owner"]);
  expect(await who("can_add_content", "organisation:school")).toEqual(["owner", "admin", "teacher", "colleague", "both"]);
  expect(await who("can_manage", "organisation:other")).toEqual(["root", "stranger"]);
});

// @lat: [[tests#Tests#Permissions#Workspaces]]
it("shares an organisation's workspace with its instructors, and nobody's own", async () => {
  expect(await who("can_use", "workspace:shared")).toEqual(["owner", "admin", "teacher", "colleague", "both"]);
  expect(await who("can_manage", "workspace:shared")).toEqual(["owner", "admin"]);
  // Not even with the app's admin.
  for (const relation of ["can_use", "can_manage"]) expect(await who(relation, "workspace:own")).toEqual(["teacher"]);
});

// @lat: [[tests#Tests#Permissions#Courses]]
it("lets a course be changed by its instructor and admins, and taken by those it is for", async () => {
  for (const id of ["course", "draft"]) expect(await who("can_edit", `course:${id}`)).toEqual(["root", "owner", "admin", "teacher"]);
  expect(await who("can_view", "course:draft")).toEqual(["root", "owner", "admin", "teacher"]);
  expect(await who("can_view", "course:course")).toEqual(["root", "owner", "admin", "teacher", "colleague", "both", "pupil"]);
  expect(await who("can_join", "course:course")).toEqual(["both", "pupil"]);
  expect(await who("can_edit", "course:open")).toEqual(["root", "freelancer"]);
  expect(await who("can_view", "course:open")).toEqual(everyone);
  expect(await who("can_join", "course:open")).toEqual(["both", "pupil", "learner"]);
  expect(await who("can_join", "course:draft")).toEqual([]);
});

// @lat: [[tests#Tests#Permissions#Invited to a course]]
it("lets in who was invited, without a role there, once the course is published", async () => {
  await writeTuples(store, [tuple("app:main", "app", "course:closed"), tuple("stranger", "student", "course:closed"), tuple("stranger", "student", "course:draft"), tuple("user:*", "published", "course:closed")], []);
  expect(await who("can_join", "course:closed")).toEqual(["stranger"]);
  expect(await who("can_view", "course:closed")).toEqual(["root", "stranger"]);
  expect(await may("stranger", "can_join", "course:draft")).toBe(false);
});

// @lat: [[tests#Tests#Permissions#Streams]]
it("gives a tutor only their stream, and lets them see its course", async () => {
  await writeTuples(store, [
    tuple("course:draft", "course", "cohort:term"), tuple("cohort:term", "cohort", "course:draft"), tuple("colleague", "instructor", "cohort:term"),
    ...[["one", "pupil"], ["two", "stranger"]].flatMap(([id, tutor]) => [tuple("cohort:term", "cohort", `stream:${id}`), tuple(`stream:${id}`, "stream", "cohort:term"), tuple(tutor!, "tutor", `stream:${id}`)]),
  ], []);
  expect(await who("can_teach", "stream:one")).toEqual(["pupil"]);
  // Who isn't a member of the organisation has no say, also if they are noted as the tutor.
  expect(await who("can_teach", "stream:two")).toEqual([]);
  expect(await who("can_teach", "cohort:term")).toEqual(["colleague"]);
  expect(await who("can_view", "course:draft")).toEqual(["root", "owner", "admin", "teacher", "colleague", "pupil"]);
  expect(await who("can_edit", "course:draft")).toEqual(["root", "owner", "admin", "teacher"]);
});

// @lat: [[tests#Tests#Permissions#Losing a role]]
it("takes away with a role all that came from it, at once", async () => {
  const lists = async (user: string) => [await listObjects(store, `user:${user}`, "can_edit", "course"), await listObjects(store, `user:${user}`, "can_use", "workspace")].map((ids) => ids.sort());
  expect(await lists("teacher")).toEqual([["course", "draft"], ["own", "shared"]]);
  await writeTuples(store, [], [tuple("teacher", "instructor", "organisation:school"), tuple("freelancer", "instructor", "app:main"), tuple("pupil", "student", "organisation:school")]);
  expect(await lists("teacher")).toEqual([[], ["own"]]);
  expect(await may("freelancer", "can_edit", "course:open")).toBe(false);
  expect(await may("pupil", "can_join", "course:course")).toBe(false);
  // Being an instructor elsewhere doesn't help.
  await writeTuples(store, [tuple("teacher", "instructor", "app:main")], []);
  expect(await may("teacher", "can_edit", "course:course")).toBe(false);
  // Sending a change again, as after a lost answer, does no harm.
  const again = [tuple("teacher", "instructor", "organisation:school")];
  for (let i = 0; i < 2; i++) await writeTuples(store, again, []);
  expect(await lists("teacher")).toEqual([["course", "draft"], ["own", "shared"]]);
});
