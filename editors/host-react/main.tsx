import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { NodesApp } from "../dist/index.mjs";
import "../dist/styles.css";
import type { EditorProps } from "./editor-protocol";
import { connect, send } from "./bridge";

const Editor = NodesApp as any;

// These are effect dependencies in NodesApp, so they have to keep their identity between renders.
const attachments = {};
const flags = { isEditable: true, isControlsEditable: true };
const features = { enableAgentButton: false, enableUnitTests: false, enableClusters: false, enableInfo: true };

const App = () => {
  const [props, setProps] = useState<EditorProps | null>(null);
  useEffect(() => connect(setProps), []);

  const callbacks = useMemo(() => ({
    onSaveDocument: ({ document }: any) => {
      // The editor already shows this document. Passing it back in keeps a later prop change from undoing it.
      queueMicrotask(() => setProps((current) => current && { ...current, document }));
      send({ type: "change", document });
    },
    onUndo: () => send({ type: "undo" }),
    onRedo: () => send({ type: "redo" }),
    onClickRunDocument: () => send({ type: "run" }),
    onOpenScriptEditor: (_: unknown, script: unknown) => send({ type: "edit-script", script }),
  }), []);

  if (!props) return null;
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <Editor document={props.document} templates={props.templates} solution={props.solution} attachments={attachments} flags={flags} features={features} {...callbacks} />
    </div>
  );
};

createRoot(document.getElementById("root")!).render(<App />);
