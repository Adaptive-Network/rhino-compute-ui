import { eq } from "drizzle-orm";
import type { NodePenDocument } from "#shared/editor-protocol";
import { highlightOf, resolveTheme } from "#shared/themes";
import sample from "../../seed/sample-document.json";

const empty = { version: 1, nodes: {}, groups: {}, clusters: {}, controls: { input: {}, output: {} }, settings: { units: "mm" } };

const sampleIn = (color: string) => ({ ...sample, groups: Object.fromEntries(Object.entries(sample.groups).map(([id, group]) => [id, { ...group, color }])) }) as unknown as NodePenDocument;

/** Starts from `document` (a NodePen file or a copy), from the sample, or from nothing. */
export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const name = toName(body.name);
  const set = await ownWorkspace(event, String(body.workspaceId));
  const [user] = await asUser(event, (db) => db.select({ theme: tables.users.theme }).from(tables.users).where(eq(tables.users.id, requireUser(event).id)));

  const id = crypto.randomUUID();
  const source = body.document !== undefined ? toDocument(body.document) : body.sample ? sampleIn(highlightOf(resolveTheme(set.theme, user!.theme), false)) : (empty as unknown as NodePenDocument);
  const document = { ...source, id, meta: { ...source.meta, name, language: source.meta?.language ?? set.language } };
  const [definition] = await asUser(event, (db) => db.insert(tables.definitions)
    .values({ id, name, document, workspaceId: set.id, editorVersion: toEditorVersion(body.editorVersion) })
    .returning({ id: tables.definitions.id }));
  return definition;
});
