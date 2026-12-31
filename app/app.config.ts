export default defineAppConfig({
  ui: {
    colors: { primary: "mint", neutral: "ink", success: "mint", info: "sky", warning: "amber", error: "red" },
    button: {
      slots: { base: "font-semibold" },
      compoundVariants: [
        // The main button looks like a NodePen node: a dark outline that stands on its own shadow.
        { color: "primary", variant: "solid", class: "node-button bg-(--button) text-(--button-ink) hover:bg-(--button)/85 active:bg-(--button) disabled:bg-(--button)" },
      ],
    },
    modal: { slots: { content: "node-card divide-y-0", title: "text-lg font-semibold" } },
    badge: { slots: { base: "font-medium" } },
  },
});
