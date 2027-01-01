<script setup lang="ts">
const { user, can } = useUser();
const { organisations, invitations } = useOrganisations();
const { data: status } = useFetch("/api/status", { key: "status" });
const links = computed(() => [
  { label: "Courses", to: "/", icon: "i-lucide-graduation-cap" },
  { label: "Definitions", to: "/definitions", icon: "i-lucide-workflow" },
  { label: "Workspaces", to: "/workspaces", icon: "i-lucide-blocks" },
  { label: "Runs", to: "/runs", icon: "i-lucide-activity" },
  ...(can.manage.value || organisations.value.length || invitations.value.length ? [{ label: "Organisations", to: "/organisations", icon: "i-lucide-building-2", isNew: !!invitations.value.length }] : []),
  ...(can.manage.value ? [{ label: "People", to: "/people", icon: "i-lucide-users" }] : []),
]);
</script>

<template>
  <div class="relative min-h-dvh">
    <div class="canvas-grid pointer-events-none absolute inset-x-0 top-0 h-88" aria-hidden="true" />
    <header class="relative border-b-2 border-(--outline) bg-default">
      <div class="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4 sm:gap-6">
        <NuxtLink to="/" aria-label="Rhino Compute, home"><AppLogo /></NuxtLink>
        <nav class="flex gap-1 overflow-x-auto">
          <UChip v-for="link in links" :key="link.to" :show="'isNew' in link && !!link.isNew" inset>
            <UButton :to="link.to" :icon="link.icon" :label="link.label" color="neutral" variant="ghost" active-variant="soft" exact :ui="{ leadingIcon: 'max-sm:hidden' }" />
          </UChip>
        </nav>
        <div class="ml-auto flex">
          <ColorModeButton />
          <UTooltip :text="user?.email ?? 'Settings'"><UButton to="/settings" icon="i-lucide-circle-user-round" color="neutral" variant="ghost" active-variant="soft" aria-label="Settings" /></UTooltip>
        </div>
      </div>
    </header>
    <main class="relative mx-auto max-w-5xl space-y-6 px-4 py-8">
      <UAlert
        v-if="status?.missing.length"
        icon="i-lucide-plug-zap"
        color="warning"
        variant="subtle"
        title="You can edit, but not run yet"
        :description="`Missing settings: ${status.missing.join(', ')}. INSTRUCTIONS.md explains each one.`"
      />
      <slot />
    </main>
  </div>
</template>
