// Lives in `<nodepen checkout>/.host` while it builds, and uses that checkout's own Vite and React.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  base: process.env.EDITOR_BASE,
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 5000 },
});
