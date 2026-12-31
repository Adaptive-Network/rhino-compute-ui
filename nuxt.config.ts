export default defineNuxtConfig({
  modules: ["@nuxt/ui", "workflow/nuxt"],
  css: ["~/assets/css/main.css"],
  // An app behind a sign-in, with an editor that only runs in the browser.
  ssr: false,
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  // Icons come from the installed set instead of api.iconify.design, so the app has no outside requests.
  icon: { provider: "server", serverBundle: { collections: ["lucide"] }, clientBundle: { scan: true }, fallbackToApi: false },
  fonts: { providers: { google: false, googleicons: false, bunny: false, fontshare: false, fontsource: false, adobe: false } },
  app: { head: { title: "Rhino Compute", htmlAttrs: { lang: "en" } } },
  vite: { optimizeDeps: { exclude: ["rhino3dm"] } },
  typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
});
