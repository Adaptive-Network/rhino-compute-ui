import { type Role, canLearn, canTeach, isAdminRole } from "#shared/roles";
import type { Theme, WorkspaceTheme } from "#shared/themes";
import { resolveTheme } from "#shared/themes";

/** `email` is null when the app runs without accounts. */
type Me = { email: string | null; roles: Role[]; theme: Theme };

/** Who is signed in: undefined until the app has asked, and null for nobody. */
export function useUser() {
  const user = useState<Me | null | undefined>("user", () => undefined);

  async function load() {
    try {
      user.value = await $fetch<Me>("/api/me");
    } catch (error) {
      if ((error as { status?: number }).status !== 401) throw error;
      user.value = null;
    }
  }
  /** Loads the app anew, so that nothing of this user stays in its memory. */
  async function signOut() {
    await $fetch("/api/auth/sign-out", { method: "POST" });
    window.location.assign("/sign-in");
  }

  const theme = computed<Theme>(() => user.value?.theme ?? { preset: "default" });
  const roles = computed(() => user.value?.roles ?? []);
  const can = { learn: computed(() => canLearn(roles.value)), teach: computed(() => canTeach(roles.value)), manage: computed(() => isAdminRole(roles.value)) };
  return { user, can, load, signOut, theme, themeOf: (workspace: WorkspaceTheme) => resolveTheme(workspace, theme.value) };
}
