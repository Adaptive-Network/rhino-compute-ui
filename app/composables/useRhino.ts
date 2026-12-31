import type { RhinoModule } from "rhino3dm";
import wasm from "rhino3dm/rhino3dm.wasm?url";

let module: Promise<RhinoModule> | undefined;

/** rhino3dm, loaded the first time a result needs it. */
export const useRhino = () => (module ??= import("rhino3dm").then(({ default: load }) => (load as any)({ locateFile: () => wasm })));
