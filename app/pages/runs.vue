<script setup lang="ts">
useHead({ title: "Runs" });
const { data: runs, refresh, status } = useFetch("/api/runs", { key: "runs" });
const open = ref<string | null>(null);
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold text-highlighted">Runs</h1>
      <UButton label="Refresh" icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="status === 'pending'" @click="refresh()" />
    </div>
    <div v-if="runs?.length" class="node-card divide-y divide-default overflow-hidden">
      <button v-for="run in runs" :key="run.id" type="button" class="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted" @click="open = run.id">
        <span class="min-w-0 flex-1">
          <span class="block truncate font-semibold text-highlighted">{{ run.kind === "image" ? `Snapshot for ${run.nodeSet}` : run.definition }}</span>
          <span class="text-sm text-muted">{{ formatAgo(run.createdAt) }}</span>
        </span>
        <span class="text-sm text-muted tabular-nums">{{ formatMs(run.timings?.totalMs) }}</span>
        <RunStatusBadge :status="run.status" />
      </button>
    </div>
    <p v-else-if="status === 'success'" class="node-card px-6 py-16 text-center text-muted">Nothing has run yet. Open a definition and press Run.</p>

    <USlideover :open="!!open" title="Run" description="Progress, results and log" @update:open="(value) => value || (open = null)">
      <template #body><RunDetails v-if="open" :run-id="open" @ended="refresh()" /></template>
    </USlideover>
  </div>
</template>
