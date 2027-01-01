<script setup lang="ts">
import type { TableColumn } from "@nuxt/ui";
import type { RunKind, RunStatus, RunTimings } from "#shared/runs";

/** Runs with what they cost the user: their own, or all of one definition or workspace. */
const props = defineProps<{ definitionId?: string; workspaceId?: string }>();
const emit = defineEmits<{ ended: [] }>();
type Run = { id: string; kind: RunKind; status: RunStatus; definition: string | null; workspace: string | null; startedBy: string | null; createdAt: string; timings: RunTimings | null; vercelUsd: number | null; rhinoUsd: number | null };

const PAGE = 50;
const limit = ref(PAGE);
const { data: runs, refresh, status, error } = useFetch<Run[]>("/api/runs", {
  key: `runs-table-${props.definitionId ?? ""}-${props.workspaceId ?? ""}`,
  query: { definitionId: props.definitionId, workspaceId: props.workspaceId, limit },
  getCachedData: () => undefined,
});
defineExpose({ refresh });
const open = ref<string | null>(null);

const { user } = useUser();
/** Students run their work in the workspace of the lesson. What that cost is theirs, so it isn't shown. */
const hasOthers = computed(() => !!runs.value?.some((run) => run.startedBy && run.startedBy !== user.value?.email));

const number = { class: { th: "text-right", td: "text-right tabular-nums" } };
const columns = computed<TableColumn<Run>[]>(() => [
  ...(props.definitionId ? [] : [{ id: "name", header: "Run" }]),
  { id: "started", header: "Started" },
  { id: "status", header: "Status" },
  ...(props.workspaceId ? [] : [{ accessorKey: "workspace", header: "Workspace" }]),
  ...(hasOthers.value ? [{ id: "by", header: "Started by", accessorFn: (run: Run) => run.startedBy ?? "" }] : []),
  { id: "runtime", header: "Runtime", accessorFn: (run) => formatMs(run.timings?.totalMs), meta: number },
  { id: "vercel", header: "Vercel", accessorFn: (run) => formatUsd(run.vercelUsd), meta: number },
  { id: "rhino", header: "Rhino", accessorFn: (run) => formatUsd(run.rhinoUsd), meta: number },
  { id: "total", header: "Total", accessorFn: (run) => formatUsd(run.vercelUsd === null ? null : run.vercelUsd + (run.rhinoUsd ?? 0)), meta: number },
]);
const nameOf = (run: Run) => (run.kind === "build" ? (props.workspaceId ? "Build" : `Build of ${run.workspace ?? "a workspace"}`) : run.definition ?? "");
const dateOf = (run: Run) => new Date(run.createdAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <div class="space-y-4">
    <UAlert v-if="error" color="error" variant="subtle" title="Couldn't load the runs" :description="errorText(error)" />
    <div v-else-if="runs?.length" class="node-card overflow-hidden">
      <UTable :data="runs" :columns="columns" :ui="{ tr: 'cursor-pointer', td: 'text-default' }" @select="(_, row) => { open = row.original.id }">
        <template #name-cell="{ row }">
          <button type="button" class="block max-w-60 truncate text-left font-semibold text-highlighted" @click.stop="open = row.original.id">{{ nameOf(row.original) }}</button>
        </template>
        <template #started-cell="{ row }">
          <button v-if="definitionId" type="button" class="font-semibold text-highlighted" :title="dateOf(row.original)" @click.stop="open = row.original.id">{{ formatAgo(row.original.createdAt) }}</button>
          <span v-else class="text-muted" :title="dateOf(row.original)">{{ formatAgo(row.original.createdAt) }}</span>
        </template>
        <template #status-cell="{ row }"><RunStatusBadge :status="row.original.status" /></template>
      </UTable>
    </div>
    <p v-else-if="status === 'success'" class="node-card px-6 py-12 text-center text-muted">Nothing has run yet. Open a definition and press Run.</p>
    <UButton v-if="runs && runs.length >= limit" label="Show more" color="neutral" variant="outline" :loading="status === 'pending'" @click="limit += PAGE" />

    <USlideover :open="!!open" title="Run" description="Progress, results and log" @update:open="(value) => value || (open = null)">
      <template #body><RunDetails v-if="open" :run-id="open" @ended="refresh(); emit('ended')" /></template>
    </USlideover>
  </div>
</template>
