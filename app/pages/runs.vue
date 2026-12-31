<script setup lang="ts">
useHead({ title: "Runs" });
const { data: spend, refresh: refreshSpend } = useFetch("/api/spend", { key: "spend", getCachedData: () => undefined });
const table = useTemplateRef("table");
const isRefreshing = ref(false);
async function refresh() {
  isRefreshing.value = true;
  await Promise.all([refreshSpend(), table.value?.refresh()]);
  isRefreshing.value = false;
}
</script>

<template>
  <div class="space-y-10">
    <section class="space-y-4">
      <div class="flex items-center justify-between gap-4">
        <h1 class="text-2xl font-semibold text-highlighted">Your spend</h1>
        <UButton label="Refresh" icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="isRefreshing" @click="refresh" />
      </div>
      <SpendTiles :spend="spend?.total" :source="spend?.source">
        <template v-if="spend">All your workspaces together. The base snapshot that everyone shares has cost {{ formatUsd(spend.shared.vercelUsd) }} on top.</template>
      </SpendTiles>
    </section>
    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Runs</h2>
      <RunsTable ref="table" @ended="refreshSpend()" />
    </section>
  </div>
</template>
