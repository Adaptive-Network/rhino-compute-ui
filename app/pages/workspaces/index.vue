<script setup lang="ts">
useHead({ title: "Workspaces" });
const { data: workspaces, error } = useFetch("/api/workspaces", { key: "workspaces" });
const { data: spend } = useFetch("/api/spend", { key: "spend", getCachedData: () => undefined });
const spentIn = (id: string) => {
  const spent = spend.value?.workspaces[id];
  return spent ? spent.vercelUsd + spent.rhinoUsd : 0;
};
const isCreating = ref(false);
const countPlugins = (workspace: { packages: unknown[]; plugins: unknown[] }) => workspace.packages.length + workspace.plugins.length;
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold text-highlighted">Workspaces</h1>
      <UButton label="New workspace" icon="i-lucide-plus" @click="isCreating = true" />
    </div>
    <WorkspaceForm v-model:open="isCreating" @saved="(id, arePackagesChanged) => navigateTo({ path: `/workspaces/${id}`, query: arePackagesChanged ? { build: '1' } : {} })" />
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />

    <ul class="grid gap-6 sm:grid-cols-2">
      <li v-for="workspace in workspaces" :key="workspace.id" class="node-card relative flex flex-col gap-2 p-4 hover:bg-muted">
        <h2><NuxtLink :to="`/workspaces/${workspace.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ workspace.name }}</NuxtLink></h2>
        <p v-if="workspace.organisation" class="flex items-center gap-1.5 text-sm text-muted"><UIcon name="i-lucide-building-2" class="size-4" />{{ workspace.organisation }}</p>
        <p v-if="workspace.description" class="text-sm text-muted">{{ workspace.description }}</p>
        <p class="mt-auto text-sm">
          {{ workspace.templateCount }} components<template v-if="countPlugins(workspace)">, {{ countPlugins(workspace) }} {{ countPlugins(workspace) === 1 ? "plugin" : "plugins" }}</template><template v-if="spentIn(workspace.id)">, about {{ formatUsd(spentIn(workspace.id)) }} spent</template>
        </p>
      </li>
    </ul>
  </div>
</template>
