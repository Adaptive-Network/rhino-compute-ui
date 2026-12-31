export default defineAppConfig({
  ui: {
    colors: { primary: "mint", neutral: "ink", success: "mint", info: "sky", warning: "amber", error: "red" },
    button: {
      slots: { base: "font-semibold" },
      compoundVariants: [
        // The main button looks like a NodePen node: a dark outline that stands on its own shadow.
        { color: "primary", variant: "solid", class: "node-button bg-mint-300 text-ink-900 hover:bg-mint-200 active:bg-mint-300 disabled:bg-mint-300 dark:bg-mint-400 dark:hover:bg-mint-300" },
      ],
    },
    modal: { slots: { content: "node-card divide-y-0", title: "text-lg font-semibold" } },
    badge: { slots: { base: "font-medium" } },
  },
});
