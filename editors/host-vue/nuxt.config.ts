// Lives in `<nodepen checkout>/<layer>/.host` while it builds, so `..` is the NodePen Nuxt layer.
export default defineNuxtConfig({
  extends: [".."],
  ssr: false,
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  app: { baseURL: process.env.EDITOR_BASE },
});
