<script setup lang="ts">
import { COLORS, type ColorName, type Colors, MAX_CORNERS, type Theme, type ThemeId, colorsOf, contrast, themes } from "#shared/themes";

useHead({ title: "Settings" });
const { user, theme, signOut } = useUser();
const toast = useToast();
const mode = useColorMode();

// The whole page wears the draft, so it is its own preview.
const copy = (value: Theme): Theme => JSON.parse(JSON.stringify(value));
const draft = ref(copy(theme.value));
usePageTheme(() => draft.value);

const isDark = computed(() => mode.value === "dark");
const side = computed(() => (isDark.value ? "dark" : "light"));
const colors = computed(() => colorsOf(draft.value, isDark.value));
const names = Object.keys(COLORS) as ColorName[];
const setColor = (name: ColorName, value: string) => (draft.value[side.value] = { ...draft.value[side.value], [name]: value });
function resetColor(name: ColorName) {
  const { [name]: _, ...rest } = draft.value[side.value] ?? {};
  if (Object.keys(rest).length) draft.value[side.value] = rest as Colors;
  else delete draft.value[side.value];
}
const isHard = computed(() => (["panels", "canvas", "nodes"] as const).filter((name) => contrast(colors.value.text, colors.value[name]) < 4.5).map((name) => COLORS[name].toLowerCase()));

const presetItems = Object.entries(themes).map(([value, { label }]) => ({ value, label }));
const hasOwnCorners = computed({
  get: () => draft.value.corners !== undefined,
  set: (value) => (value ? (draft.value.corners = 8) : delete draft.value.corners),
});
/** Another preset starts afresh: colours picked to go with the last one rarely suit the next. */
const choosePreset = (preset: ThemeId) => (draft.value = { preset });

const isChanged = computed(() => JSON.stringify(draft.value) !== JSON.stringify(theme.value));
const isCustom = computed(() => Object.keys(draft.value).length > 1);
const isBusy = ref(false);
async function save() {
  isBusy.value = true;
  try {
    const saved = await $fetch<{ theme: Theme }>("/api/me", { method: "PUT", body: { theme: draft.value } });
    user.value = { ...user.value!, theme: saved.theme };
    draft.value = copy(saved.theme);
    toast.add({ title: "Theme saved", color: "success" });
  } catch (e) {
    toast.add({ title: "Couldn't save your theme", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
const leave = () => signOut().catch((e) => toast.add({ title: "Couldn't sign you out", description: errorText(e), color: "error" }));
</script>

<template>
  <div class="space-y-10">
    <h1 class="text-2xl font-semibold text-highlighted">Settings</h1>

    <section v-if="user?.email" class="flex flex-wrap items-center justify-between gap-4">
      <p>Signed in as <span class="font-medium text-highlighted">{{ user.email }}</span></p>
      <UButton label="Sign out" icon="i-lucide-log-out" color="neutral" variant="outline" @click="leave" />
    </section>

    <section class="space-y-6">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Your theme</h2>
        <p class="text-muted">For the app, the editor, and every workspace that doesn't have a theme of its own.</p>
      </div>

      <div class="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <form id="theme" class="node-card space-y-6 p-5" @submit.prevent="save">
          <UFormField label="Start from">
            <URadioGroup :model-value="draft.preset" :items="presetItems" variant="table" indicator="hidden" :ui="{ fieldset: 'grid grid-cols-2 gap-2 sm:grid-cols-4', item: 'rounded-md border-2 p-2', label: 'block' }" @update:model-value="(value) => choosePreset(value as ThemeId)">
              <template #label="{ item }"><ThemeSwatch :theme="{ preset: item.value as ThemeId }" class="mb-1.5" />{{ item.label }}</template>
            </URadioGroup>
          </UFormField>

          <fieldset class="space-y-3">
            <div class="flex items-center justify-between gap-4">
              <legend class="text-sm font-medium">{{ isDark ? "Dark" : "Light" }} colours</legend>
              <UButton :label="isDark ? 'Edit the light ones' : 'Edit the dark ones'" :icon="isDark ? 'i-lucide-sun' : 'i-lucide-moon'" size="sm" color="neutral" variant="ghost" @click="mode.preference = isDark ? 'light' : 'dark'" />
            </div>
            <div class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              <div v-for="name in names" :key="name" class="flex h-9 items-center gap-3">
                <input :id="`color-${name}`" type="color" :value="colors[name]" class="h-8 w-11 shrink-0 cursor-pointer rounded border-2 border-(--outline) bg-default p-0.5" @input="setColor(name, ($event.target as HTMLInputElement).value)">
                <label :for="`color-${name}`" class="flex-1 text-sm">{{ COLORS[name] }}</label>
                <UButton v-if="draft[side]?.[name]" icon="i-lucide-undo-2" size="sm" color="neutral" variant="ghost" :aria-label="`Undo ${COLORS[name].toLowerCase()}`" @click="resetColor(name)" />
              </div>
            </div>
            <p v-if="isHard.length" class="flex gap-2 text-sm text-warning" role="status"><UIcon name="i-lucide-triangle-alert" class="mt-0.5 size-4 shrink-0" />Text will be hard to read on the {{ isHard.join(" and ") }}.</p>
          </fieldset>

          <div class="space-y-3">
            <USwitch v-model="hasOwnCorners" label="Choose how round corners are" />
            <USlider v-if="draft.corners !== undefined" v-model="draft.corners" :min="0" :max="MAX_CORNERS" aria-label="Corners" />
          </div>

          <div class="flex flex-wrap gap-3">
            <UButton type="submit" label="Save" :disabled="!isChanged" :loading="isBusy" />
            <UButton v-if="isChanged" label="Discard" color="neutral" variant="ghost" @click="draft = copy(theme)" />
            <UButton v-if="isCustom" label="Back to the preset" color="neutral" variant="ghost" class="ml-auto" @click="choosePreset(draft.preset)" />
          </div>
        </form>

        <ThemePreview class="h-72 lg:h-auto" />
      </div>
    </section>
  </div>
</template>
