// scripts/build-editors.mjs copies this folder into a workspace and says there what `nodepen` is: the released
// package, or the build of a checkout. Vite and React come from that workspace.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  base: process.env.EDITOR_BASE,
  plugins: [react()],
  resolve: { alias: [
    { find: /^nodepen$/, replacement: process.env.EDITOR_SOURCE! },
    { find: /^nodepen\/styles\.css$/, replacement: process.env.EDITOR_STYLES! },
  ] },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 5000 },
});
