<script setup lang="ts">
import { ConfirmDelete } from "#components";
import type { RunStatus } from "#shared/runs";
import editors from "~~/editors/versions.json";

/** Every definition, or those of one workspace. */
const props = defineProps<{ workspaceId?: string }>();
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { data, refresh, status, error } = useFetch("/api/definitions", { key: "definitions" });
const definitions = computed(() => data.value?.filter((item) => !props.workspaceId || item.workspaceId === props.workspaceId));
const isCreating = ref(false);
const editorLabel = (id: string) => editors.versions.find((version) => version.id === id)?.label ?? id;

async function duplicate(id: string) {
  const { name, document, workspaceId, editorVersion } = await $fetch(`/api/definitions/${id}`);
  await $fetch("/api/definitions", { method: "POST", body: { name: `${name} copy`, document, workspaceId, editorVersion } });
  await refresh();
}
async function remove(id: string, name: string) {
  if (!(await confirm.open({ name }).result)) return;
  await $fetch(`/api/definitions/${id}`, { method: "DELETE" });
  await refresh();
}
const attempt = (action: Promise<void>) => action.catch((e) => toast.add({ title: "That didn't work", description: errorText(e), color: "error" }));
</script>

<template>
  <section class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <component :is="workspaceId ? 'h2' : 'h1'" class="font-semibold text-highlighted" :class="workspaceId ? 'text-lg' : 'text-2xl'">Definitions</component>
      <UButton v-if="definitions?.length" label="New definition" icon="i-lucide-plus" @click="isCreating = true" />
    </div>
    <NewDefinition v-model:open="isCreating" :workspace-id="workspaceId" />

    <UAlert v-if="error" color="error" variant="subtle" title="Couldn't load your definitions" :description="errorText(error)" />
    <div v-else-if="definitions?.length" class="node-card divide-y divide-default overflow-hidden">
      <div v-for="item in definitions" :key="item.id" class="relative flex items-center gap-4 px-4 py-3 hover:bg-muted">
        <div class="min-w-0 flex-1">
          <NuxtLink :to="`/definitions/${item.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ item.name }}</NuxtLink>
          <p class="truncate text-sm text-muted">{{ item.nodeCount }} {{ item.nodeCount === 1 ? "node" : "nodes" }}<template v-if="!workspaceId">, {{ item.workspace }}</template>, {{ editorLabel(item.editorVersion) }} editor</p>
        </div>
        <RunStatusBadge v-if="item.lastRun" :status="(item.lastRun as RunStatus)" />
        <span class="shrink-0 text-sm text-muted max-sm:hidden">{{ formatAgo(item.updatedAt) }}</span>
        <UDropdownMenu
          :items="[{ label: 'Runs', icon: 'i-lucide-table-2', to: `/definitions/${item.id}/runs` }, { label: 'Duplicate', icon: 'i-lucide-copy', onSelect: () => { attempt(duplicate(item.id)) } }, { label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => { attempt(remove(item.id, item.name)) } }]"
        >
          <UButton icon="i-lucide-ellipsis" color="neutral" variant="ghost" class="relative" :aria-label="`Actions for ${item.name}`" />
        </UDropdownMenu>
      </div>
    </div>
    <div v-else-if="status === 'success'" class="node-card flex flex-col items-center gap-4 px-6 py-16 text-center">
      <p class="max-w-sm text-muted">Draw a Grasshopper definition in NodePen, then run it on Rhino Compute in a sandbox of its own.</p>
      <UButton label="New definition" icon="i-lucide-plus" size="lg" @click="isCreating = true" />
    </div>
  </section>
</template>
