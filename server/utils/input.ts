import type { H3Event } from "h3";
import type { Instruction } from "@adaptive-network/nodepen-core";
import { type Classmate, MAX_CLASS, MAX_NAME } from "#shared/class-list";
import { MAX_DAILY_RUNS, MAX_INCLUDED_RUNS, MAX_INSTRUCTIONS } from "#shared/courses";
import { MAX_COMMENT, MAX_COMMENT_NODES, type Point } from "#shared/live";
import type { NodePenDocument, NodeTemplate } from "#shared/nodepen";
import { COLORS, type Colors, MAX_CORNERS, type Theme, isThemeId } from "#shared/themes";
import { ORGANISATION_ROLES, ORGANISATION_TYPES, type OrganisationRole, type OrganisationType, ROLES, type Role, MAX_PLACES } from "#shared/roles";
import type { ComponentFilter, Package } from "#shared/runs";
import { SAFE } from "../compute/policy";

export const invalid = (message: string) => createError({ statusCode: 400, statusMessage: message });
export const forbidden = (message: string) => createError({ statusCode: 403, statusMessage: message });
export const notFound = (what: string) => createError({ statusCode: 404, statusMessage: `${what} not found` });
export const conflict = (message: string) => createError({ statusCode: 409, statusMessage: message });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export async function readObject(event: H3Event) {
  const body = await readBody(event);
  if (!isObject(body)) throw invalid("The body must be a JSON object");
  return body;
}

const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function uuidParam(event: H3Event) {
  const id = getRouterParam(event, "id") ?? "";
  if (!isUuid(id)) throw notFound("Page");
  return id;
}

export function toUuid(value: unknown, what: string) {
  if (!isUuid(value)) throw invalid(`${what} isn't a valid id`);
  return value;
}

export function toText(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw invalid(`The text can have at most ${max} characters`);
  return value;
}

export function toBoolean(value: unknown) {
  if (typeof value !== "boolean") throw invalid("That must be true or false");
  return value;
}

/** Only the combinations in `ROLES`: an admin is nothing else as well. */
export function toRoles(value: unknown): Role[] {
  if (typeof value !== "string" || !Object.hasOwn(ROLES, value)) throw invalid("Unknown role");
  return [...ROLES[value as keyof typeof ROLES].roles];
}

export function toOrganisationRoles(value: unknown): OrganisationRole[] {
  if (typeof value !== "string" || !Object.hasOwn(ORGANISATION_ROLES, value)) throw invalid("Unknown role");
  return [...ORGANISATION_ROLES[value as keyof typeof ORGANISATION_ROLES].roles];
}

export function toOrganisationType(value: unknown) {
  if (typeof value !== "string" || !Object.hasOwn(ORGANISATION_TYPES, value)) throw invalid("Unknown type of organisation");
  return value as OrganisationType;
}

export function toEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) throw invalid("That isn't an email address");
  return email;
}

export function toName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 200) throw invalid("Give it a name of at most 200 characters");
  return name;
}

export function toDocument(value: unknown) {
  if (!isObject(value) || !["meta", "nodes", "groups", "clusters", "controls", "settings"].every((key) => isObject(value[key])))
    throw invalid("That isn't a NodePen document");
  return value as NodePenDocument;
}

export function toTemplates(value: unknown) {
  if (!Array.isArray(value) || !value.length) throw invalid("Templates must be a list with at least one component");
  const bad = value.findIndex((item) => !isObject(item) || typeof item.guid !== "string" || typeof item.name !== "string" || !Array.isArray(item.inputs) || !Array.isArray(item.outputs));
  if (bad !== -1) throw invalid(`Template ${bad + 1} needs a guid, a name, inputs and outputs`);
  return value.map((item) => ({ keywords: [], toggles: [], category: "", subcategory: "", libraryName: "", nickName: item.name, description: "", isObsolete: false, isHidden: false, ...item })) as NodeTemplate[];
}

export function toPackages(value: unknown): Package[] {
  if (!Array.isArray(value)) throw invalid("Packages must be a list");
  return value.map((item) => {
    if (!isObject(item) || !SAFE.test(String(item.name)) || !SAFE.test(String(item.version)) || String(item.name).startsWith("-"))
      throw invalid("Each package needs a name and a version, with only letters, digits, '.', '_' and '-'");
    return { name: String(item.name), version: String(item.version) };
  });
}

export function toComponentFilter(value: unknown): ComponentFilter {
  if (value !== "all" && value !== "marked") throw invalid("Show all plugin components, or only the marked ones");
  return value;
}

/** What is in a course by id, with what is in that. */
type Order = { id: string; items: Order[] };
export function toOrder(value: unknown, depth = 0): Order[] {
  // Chapters, lessons and steps.
  if (!Array.isArray(value) || (depth > 2 && value.length)) throw invalid("The order must be a list of chapters, lessons and steps");
  return value.map((item: unknown) => {
    if (!isObject(item)) throw invalid("The order must be a list of chapters, lessons and steps");
    return { id: toUuid(item.id, "An item"), items: toOrder(item.items ?? [], depth + 1) };
  });
}

/** Also rebuilds them, so that nothing else ends up in the database. */
// @lat: [[courses#Courses#Instructions]]
export function toInstructions(value: unknown): Instruction[] {
  const bad = invalid("The instructions aren't valid");
  if (!Array.isArray(value)) throw bad;
  if (value.length > MAX_INSTRUCTIONS) throw invalid(`A step can have at most ${MAX_INSTRUCTIONS} instructions`);
  const toId = (id: unknown) => { if (typeof id !== "string" || !id || id.length > 100) throw bad; return id; };
  const toIndex = (index: unknown) => { if (!Number.isInteger(index) || Number(index) < 0) throw bad; return Number(index); };
  const toNode = (node: unknown) => { if (!isObject(node)) throw bad; return { id: toId(node.id), templateId: toId(node.templateId) }; };
  const toEnd = (end: unknown) => ({ ...toNode(end), index: toIndex((end as Record<string, unknown>).index) });
  return value.map((item) => {
    if (!isObject(item)) throw bad;
    const base = { id: toId(item.id), ...(item.text !== undefined && { text: toText(item.text, 500) }) };
    if (item.type === "add") {
      const { position, via } = item;
      if (via !== undefined && via !== "library" && via !== "search") throw bad;
      if (position !== undefined && !(isObject(position) && Number.isFinite(position.x) && Number.isFinite(position.y))) throw bad;
      return { ...base, type: "add", node: toNode(item.node), ...(via !== undefined && { via }), ...(position !== undefined && { position: { x: Number(position.x), y: Number(position.y) } }) };
    }
    if (item.type === "connect") return { ...base, type: "connect", from: toEnd(item.from), to: toEnd(item.to) };
    if (item.type !== "click") throw bad;
    const { port } = item;
    if (port === undefined) return { ...base, type: "click", node: toNode(item.node) };
    if (!isObject(port) || (port.direction !== "input" && port.direction !== "output")) throw bad;
    return { ...base, type: "click", node: toNode(item.node), port: { direction: port.direction, index: toIndex(port.index) } };
  });
}

/** A moment, or null for none. */
export function toDate(value: unknown) {
  if (value === null) return null;
  const date = typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) ? new Date(value) : new Date(NaN);
  if (Number.isNaN(+date)) throw invalid("That isn't a date");
  return date;
}

/** Each address once, because Postgres refuses to add the same row twice in one go. */
export function toClassmates(value: unknown): (Classmate & { streamId: string | null })[] {
  if (!Array.isArray(value) || value.length > MAX_CLASS) throw invalid(`Add at most ${MAX_CLASS} people at once`);
  const people = value.map((item) => {
    if (!isObject(item)) throw invalid("Each person needs an email address");
    return { email: toEmail(item.email), name: toText(item.name ?? "", MAX_NAME).trim(), streamId: item.streamId ? toUuid(item.streamId, "The stream") : null };
  });
  return [...new Map(people.map((person) => [person.email, person])).values()];
}

/** Null when students pay for their own runs. */
export function toIncludedRuns(value: unknown) {
  if (value !== null && (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_INCLUDED_RUNS)) throw invalid(`Runs that come with a course must be between 1 and ${MAX_INCLUDED_RUNS}`);
  return value as number | null;
}

export function toDailyRuns(value: unknown) {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_DAILY_RUNS) throw invalid(`Runs per day must be between 1 and ${MAX_DAILY_RUNS}`);
  return value as number;
}

/** Of the beta. */
export function toPlaces(value: unknown) {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_PLACES) throw invalid(`Places must be between 0 and ${MAX_PLACES}`);
  return value as number;
}

/** The colours end up in a style attribute, so nothing but `#rrggbb` gets through. */
function toColors(value: unknown): Colors {
  if (!isObject(value)) throw invalid("The colours must be an object");
  const colors = Object.entries(value);
  if (colors.some(([name, color]) => !Object.hasOwn(COLORS, name) || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) throw invalid("Colours must look like #7bbfa5");
  return Object.fromEntries(colors);
}

export function toTheme(value: unknown): Theme {
  if (!isObject(value) || !isThemeId(value.preset)) throw invalid("Unknown theme");
  const { preset, light, dark, corners } = value;
  if (corners !== undefined && !(Number.isInteger(corners) && Number(corners) >= 0 && Number(corners) <= MAX_CORNERS)) throw invalid(`Corners go from 0 to ${MAX_CORNERS}`);
  return { preset, ...(light !== undefined && { light: toColors(light) }), ...(dark !== undefined && { dark: toColors(dark) }), ...(corners !== undefined && { corners: Number(corners) }) };
}

export function toComment(value: unknown) {
  const text = toText(value, MAX_COMMENT).trim();
  if (!text) throw invalid("Write something first");
  return text;
}

export function toNodeIds(value: unknown, max = MAX_COMMENT_NODES): string[] {
  if (!Array.isArray(value) || value.length > max || value.some((id) => typeof id !== "string" || !id || id.length > 100)) throw invalid(`Nodes must be a list of at most ${max} ids`);
  return [...new Set<string>(value)];
}

export function toPoint(value: unknown): Point | null {
  if (!isObject(value)) return null;
  const { x, y } = value;
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x as number, y: y as number } : null;
}
