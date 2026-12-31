import { appVariables, type ThemeId } from "#shared/themes";

/** The class and style that give an element, and everything in it, a workspace's look. */
export function useThemed() {
  const mode = useColorMode();
  return (theme: ThemeId) => {
    const style = appVariables(theme, mode.value === "dark");
    return style ? { class: "themed", style } : {};
  };
}

/** Gives the whole page a workspace's look, menus and dialogs included. */
export function usePageTheme(theme: () => ThemeId | undefined) {
  const themed = useThemed();
  const look = computed(() => themed(theme() ?? "default"));
  useHead({
    htmlAttrs: {
      class: () => look.value.class,
      style: () => look.value.style && Object.entries(look.value.style).map(([name, value]) => `${name}:${value}`).join(";"),
    },
  });
}
