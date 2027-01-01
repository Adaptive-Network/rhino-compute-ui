<script setup lang="ts">
const { workspaceId } = defineProps<{ workspaceId: string }>();
const { data: usage, error, refresh } = useFetch(() => `/api/workspaces/${workspaceId}/usage` as "/api/workspaces/:id/usage", { key: `usage-${workspaceId}`, getCachedData: () => undefined });
defineExpose({ refresh });

const tiles = computed(() => [
  { label: usage.value?.source === "local" ? "Runs" : "Sandbox runs", value: usage.value?.sandboxRuns.toLocaleString("en") },
  { label: "Average runtime", value: usage.value && formatMs(usage.value.averageMs) },
  { label: "Scripts", value: usage.value?.definitions.toLocaleString("en") },
  { label: "Storage", value: usage.value && formatGb(usage.value.storageBytes) },
]);
</script>

<template>
  <div class="space-y-10">
    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Spend</h2>
      <SpendTiles :spend="usage?.spend" :source="usage?.source">What you spent here. Builds and the storage of snapshots count for who made the workspace. The base snapshot that all workspaces share counts for nobody.</SpendTiles>
    </section>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Usage</h2>
      <StatTiles :tiles />
      <p class="text-sm text-muted">Runs of students on your lessons count towards their own usage and spend. Only the storage includes them.</p>
      <p v-if="error" class="text-sm text-muted">Couldn't read the usage: {{ errorText(error) }}</p>
      <p v-else-if="usage && !usage.isCurrent" class="text-sm text-muted">Vercel didn't answer, so spend and sandbox numbers are from the last time it did.</p>
      <p v-else-if="usage?.source === 'local'" class="text-sm text-muted">Runs go to your own Compute here, so these are the app's own numbers instead of Vercel's.</p>
    </section>
  </div>
</template>
