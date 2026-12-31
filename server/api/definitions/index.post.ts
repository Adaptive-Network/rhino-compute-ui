import { eq } from "drizzle-orm";
import type { NodePenDocument } from "#shared/editor-protocol";
import sample from "../../seed/sample-document.json";

const empty = { version: 1, nodes: {}, groups: {}, clusters: {}, controls: { input: {}, output: {} }, settings: { units: "mm" } };

/** Starts from `document` (a NodePen file or a copy), from the sample, or from nothing. */
export default defineEventHandler(async (event) => {
  const body = await readObject(event);
  const name = toName(body.name);
  const db = await useDb();
  const [set] = await db.select({ id: tables.workspaces.id, language: tables.workspaces.language }).from(tables.workspaces).where(eq(tables.workspaces.id, String(body.workspaceId)));
  if (!set) throw invalid("Choose a workspace");

  const id = crypto.randomUUID();
  const source = body.document !== undefined ? toDocument(body.document) : body.sample ? (sample as unknown as NodePenDocument) : (empty as unknown as NodePenDocument);
  const document = { ...source, id, meta: { ...source.meta, name, language: source.meta?.language ?? set.language } };
  const [definition] = await db.insert(tables.definitions)
    .values({ id, name, document, workspaceId: set.id, editorVersion: toEditorVersion(body.editorVersion) })
    .returning({ id: tables.definitions.id });
  return definition;
});
