import type { RhinoModule } from "rhino3dm";
import wasm from "rhino3dm/rhino3dm.wasm?url";

let module: Promise<RhinoModule> | undefined;

/** rhino3dm, loaded the first time a result needs it. */
export const useRhino = () =>
  // @ts-expect-error The package has no types for its ES module, which is the build that a browser can import.
  (module ??= import("rhino3dm/rhino3dm.module.min.js").then(({ default: load }) => load({ locateFile: () => wasm }) as Promise<RhinoModule>));
