export default defineNuxtConfig({
  extends: ["@adaptive-network/nodepen-nuxt"],
  modules: ["@nuxt/ui", "workflow/nuxt"],
  css: ["~/assets/css/main.css"],
  // An app behind a sign-in, with an editor that only runs in the browser.
  ssr: false,
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  // Icons come from the installed set instead of api.iconify.design, so the app has no outside requests.
  icon: { provider: "server", serverBundle: { collections: ["lucide"] }, clientBundle: { scan: true }, fallbackToApi: false },
  fonts: { providers: { google: false, googleicons: false, bunny: false, fontshare: false, fontsource: false, adobe: false } },
  app: {
    head: {
      title: "Nodal",
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ],
      htmlAttrs: { lang: "en" },
      // The first mention of a layer sets its place. NodePen's goes after Tailwind's reset, which would undo its buttons.
      style: [{ innerHTML: "@layer theme, base, nodes, components, utilities;", tagPriority: "critical" }],
    },
  },
  vite: { optimizeDeps: { exclude: ["rhino3dm"] } },
  typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
});
