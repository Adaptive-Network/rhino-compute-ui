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
  <section class="space-y-3" aria-label="Usage">
    <dl class="node-card grid grid-cols-2 gap-px overflow-hidden bg-accented sm:grid-cols-4">
      <div v-for="{ label, value } in tiles" :key="label" class="bg-default px-4 py-3">
        <dt class="text-sm text-muted">{{ label }}</dt>
        <dd class="text-xl font-semibold text-highlighted">{{ value ?? "–" }}</dd>
      </div>
    </dl>
    <p v-if="error" class="text-sm text-muted">Couldn't read the usage: {{ errorText(error) }}</p>
    <p v-else-if="usage && !usage.isCurrent" class="text-sm text-muted">Vercel didn't answer, so the sandbox numbers are from the last time it did.</p>
    <p v-else-if="usage?.source === 'local'" class="text-sm text-muted">Runs go to your own Compute here, so these are the app's own numbers instead of Vercel's.</p>
  </section>
</template>
