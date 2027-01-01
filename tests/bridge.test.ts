import { expect, it, vi } from "vitest";
import type { EditorProps, NodePenDocument } from "../shared/editor-protocol";

// @lat: [[tests#Tests#Editor bridge#Results keep edits]]
it("keeps the editor's edits when results arrive", async () => {
  let receive = (_: object) => {};
  const parent = { postMessage: vi.fn() };
  const origin = "http://localhost";
  vi.stubGlobal("window", { parent, location: { origin }, addEventListener: (_: string, listener: typeof receive) => (receive = listener) });
  vi.stubGlobal("document", { documentElement: { classList: { toggle() {} }, style: Object.assign([], { setProperty() {}, removeProperty() {} }) } });
  const { connect, send } = await import("../editors/bridge");

  const shown: EditorProps[] = [];
  connect((props) => shown.push(props));
  const fromApp = (type: "load" | "update", props: Partial<EditorProps>) => receive({ data: { channel: "nodepen", type, props }, origin, source: parent });
  const withNodes = (...ids: string[]) => ({ id: "definition", nodes: Object.fromEntries(ids.map((id) => [id, {}])) }) as unknown as NodePenDocument;

  fromApp("load", { document: withNodes(), templates: [], solution: null, dark: false, theme: {} });
  const edited = withNodes("a", "b");
  send({ type: "change", document: edited });
  fromApp("update", { solution: { solutionId: "run" } });
  // The same object, so that the editor doesn't load its own document again.
  expect(shown.at(-1)!.document).toBe(edited);
  expect(shown.at(-1)!.solution).toEqual({ solutionId: "run" });

  const undone = withNodes("a");
  fromApp("update", { document: undone });
  fromApp("update", { dark: true });
  expect(shown.at(-1)!.document).toBe(undone);
  vi.unstubAllGlobals();
});
