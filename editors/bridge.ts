// Copied into each host at build time, next to editor-protocol.ts.
import type { EditorProps, FromEditor, ToEditor } from "./editor-protocol";

type Message = FromEditor extends infer M ? (M extends { channel: string } ? Omit<M, "channel"> : never) : never;

/** Structured clone can't copy proxies or functions, and a document is plain JSON anyway. */
export const send = (message: Message) =>
  window.parent.postMessage(JSON.parse(JSON.stringify({ channel: "nodepen", ...message })), window.location.origin);

/** Calls `onProps` with everything on load, and with the merged props after each update. */
export function connect(onProps: (props: EditorProps) => void) {
  let props: EditorProps | null = null;
  const { classList, style } = document.documentElement;
  window.addEventListener("message", ({ data, origin, source }: MessageEvent<ToEditor>) => {
    if (origin !== window.location.origin || source !== window.parent || data?.channel !== "nodepen") return;
    if (data.type === "load") props = data.props;
    else if (props) props = { ...props, ...data.props };
    if (!props) return;
    classList.toggle("np-theme-dark", props.dark);
    // Before the editor renders, because its 3D view reads the colours only once.
    for (const name of [...style]) if (name.startsWith("--np-")) style.removeProperty(name);
    for (const [name, value] of Object.entries(props.theme)) style.setProperty(name, value);
    onProps(props);
  });
  send({ type: "ready" });
}
