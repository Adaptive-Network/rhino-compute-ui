// scripts/build-editors.mjs copies this folder into a workspace and says there what the NodePen Nuxt layer is:
// the released package, or a folder in a checkout.
export default defineNuxtConfig({
  extends: [process.env.EDITOR_SOURCE!],
  ssr: false,
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  app: { baseURL: process.env.EDITOR_BASE },
});
