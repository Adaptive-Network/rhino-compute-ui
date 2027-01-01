import { appVariables, nestedVariables, type Theme } from "#shared/themes";

/** The class and style that give an element, and everything in it, a theme. */
export function useThemed() {
  const mode = useColorMode();
  return (theme: Theme) => ({ class: "themed", style: nestedVariables(theme, mode.value === "dark") });
}

type PageTheme = { theme: Theme };
const usePageThemeState = () => useState<PageTheme | null>("page-theme", () => null);

/** Shows a page in another theme than the user's saved one, such as a draft of it, until the page is left. */
export function usePageTheme(theme: () => Theme | undefined) {
  const state = usePageThemeState();
  let mine: PageTheme | null = null;
  watch(theme, (value) => (state.value = mine = value ? markRaw({ theme: value }) : null), { immediate: true, deep: true });
  // The next page may have set its theme already.
  onScopeDispose(() => toRaw(state.value) === mine && (state.value = null));
}

/** Gives the whole app its look, menus and dialogs included. For app.vue. */
export function useAppTheme() {
  const state = usePageThemeState();
  const mode = useColorMode();
  const { theme } = useUser();
  const look = computed(() => appVariables(state.value?.theme ?? theme.value, mode.value === "dark"));
  useHead({
    htmlAttrs: {
      class: () => (look.value ? "themed" : undefined),
      style: () => look.value ? Object.entries(look.value).map(([name, value]) => `${name}:${value}`).join(";") : undefined,
    },
  });
}
