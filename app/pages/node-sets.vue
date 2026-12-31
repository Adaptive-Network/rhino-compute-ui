<script setup lang="ts">
import { ConfirmDelete } from "#components";

useHead({ title: "Node sets" });
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { data: sets, refresh, error } = useFetch("/api/node-sets", { key: "node-sets" });
const { data: status } = useFetch("/api/status", { key: "status" });

type NodeSet = NonNullable<typeof sets.value>[number];
const editing = shallowRef<NodeSet>();
const isFormOpen = ref(false);
const openForm = (set?: NodeSet) => {
  editing.value = set;
  isFormOpen.value = true;
};

const building = ref<string | null>(null);
async function attempt(title: string, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (e) {
    toast.add({ title, description: errorText(e), color: "error" });
  }
}
const build = (set: NodeSet) => attempt("Couldn't start the build", async () => {
  building.value = (await $fetch<{ id: string }>(`/api/node-sets/${set.id}/image`, { method: "POST" })).id;
});
const remove = (set: NodeSet) => attempt("Couldn't delete it", async () => {
  if (!(await confirm.open({ name: set.name }).result)) return;
  await $fetch<unknown>(`/api/node-sets/${set.id}`, { method: "DELETE" as const });
  await refresh();
});
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold text-highlighted">Node sets</h1>
      <UButton label="New node set" icon="i-lucide-plus" @click="openForm()" />
    </div>
    <NodeSetForm v-model:open="isFormOpen" :set="editing" @saved="refresh()" />
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />

    <ul class="grid gap-6 sm:grid-cols-2">
      <li v-for="set in sets" :key="set.id" class="node-card flex flex-col gap-3 p-4">
        <div class="flex items-start justify-between gap-2">
          <h2 class="font-semibold text-highlighted">{{ set.name }}</h2>
          <UBadge :label="set.language === 'gh' ? 'Grasshopper 1' : 'Grasshopper 2'" color="neutral" variant="subtle" class="shrink-0" />
        </div>
        <p class="text-sm text-muted">{{ set.description || "No description" }}</p>
        <p class="text-sm">{{ set.templateCount }} components<template v-if="set.packages.length">, with {{ set.packages.map((item) => `${item.name} ${item.version}`).join(", ") }}</template></p>
        <div class="mt-auto flex items-center gap-2 pt-1">
          <template v-if="set.language === 'gh' && status?.compute === 'vercel'">
            <UBadge v-if="set.isImageReady" label="Snapshot ready" icon="i-lucide-check" variant="subtle" />
            <UTooltip v-else text="The first run builds it too, but takes several minutes longer">
              <UButton label="Build snapshot" icon="i-lucide-package" size="sm" color="neutral" variant="outline" :disabled="!!status.missing.length" @click="build(set)" />
            </UTooltip>
          </template>
          <template v-if="!set.isBuiltIn">
            <UButton icon="i-lucide-pencil" size="sm" color="neutral" variant="ghost" class="ml-auto" :aria-label="`Edit ${set.name}`" @click="openForm(set)" />
            <UButton icon="i-lucide-trash-2" size="sm" color="error" variant="ghost" :aria-label="`Delete ${set.name}`" @click="remove(set)" />
          </template>
          <span v-else class="ml-auto text-sm text-muted">Built in</span>
        </div>
      </li>
    </ul>

    <USlideover :open="!!building" title="Snapshot" description="It keeps building if you close this" @update:open="(value) => value || (building = null)">
      <template #body><RunDetails v-if="building" :run-id="building" @ended="refresh()" /></template>
    </USlideover>
  </div>
</template>
