<script setup lang="ts">
import { ConfirmDelete } from "#components";
import type { LibraryTemplate } from "#shared/nodepen";

const route = useRoute();
const id = route.params.id as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);

const { data: status } = useFetch("/api/status", { key: "status" });
const { data: workspaces, refresh, error } = await useFetch("/api/workspaces", { key: "workspaces" });
const workspace = computed(() => workspaces.value?.find((item) => item.id === id));
if (!workspace.value) await refresh(); // The list can be from before this workspace was created.
if (!workspace.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: error.value ? errorText(error.value) : "Workspace not found", fatal: true });
usePage(() => ({ title: workspace.value?.name ?? "Workspace", parent: { label: "Workspaces", to: "/workspaces" } }));

const { data: templates, refresh: refreshTemplates } = useFetch<LibraryTemplate[]>(`/api/workspaces/${id}/templates`, { key: `templates-${id}` });
const pluginComponents = computed(() => {
  const groups = new Map<string, LibraryTemplate[]>();
  for (const template of templates.value ?? []) if (template.isPlugin) groups.set(template.libraryName, [...(groups.get(template.libraryName) ?? []), template]);
  return [...groups];
});
const hasPlugins = computed(() => !!(workspace.value?.packages.length || workspace.value?.plugins.length));
const isGrasshopper1 = computed(() => workspace.value?.language === "gh");
const canBuild = computed(() => isGrasshopper1.value && !status.value?.missing.length);

async function attempt(title: string, action: () => Promise<unknown>) {
  try {
    await action();
    return true;
  } catch (e) {
    toast.add({ title, description: errorText(e), color: "error" });
    return false;
  }
}
const usage = useTemplateRef("usage");
const runs = useTemplateRef("runs");
const reload = () => Promise.all([refresh(), refreshTemplates(), usage.value?.refresh(), runs.value?.refresh()]);

// ---- Building -----------------------------------------------------------------------------------------------
const building = ref<string | null>(null);
const isBuildOpen = ref(false);

/** Installs what the workspace has now. A build of older contents is stopped, since its result isn't wanted any more. */
const build = () => attempt("Couldn't start the build", async () => {
  if (building.value) await $fetch<unknown>(`/api/runs/${building.value}` as string, { method: "DELETE" }).catch(() => {});
  building.value = (await $fetch<{ id: string }>(`/api/workspaces/${id}/build`, { method: "POST" })).id;
  isBuildOpen.value = true;
});
async function ended(run: { id: string }) {
  if (run.id === building.value) building.value = null;
  await reload();
}
const shownBuild = ref<string | null>(null);
watch(building, (run) => run && (shownBuild.value = run));

const changed = async (needsBuild = true) => {
  await reload();
  if (needsBuild && canBuild.value) await build();
};
onMounted(() => {
  if (route.query.build === undefined) return;
  navigateTo({ query: {} }, { replace: true });
  if (canBuild.value) build();
});

// ---- Plugins --------------------------------------------------------------------------------------------------
const files = shallowRef<File[] | null>(null);
const uploading = ref("");
watch(files, async (list) => {
  if (!list?.length) return;
  let added = 0;
  for (const file of list) {
    uploading.value = file.name;
    if (await attempt(`Couldn't add ${file.name}`, () => uploadPlugin(id, file))) added++;
  }
  uploading.value = "";
  files.value = null;
  if (added) await changed();
});
const removePlugin = async (plugin: { id: string; fileName: string }) => {
  if (!(await confirm.open({ name: plugin.fileName }).result)) return;
  if (await attempt("Couldn't delete it", () => $fetch<unknown>(`/api/plugins/${plugin.id}` as string, { method: "DELETE" }))) await changed();
};

// ---- The workspace itself ---------------------------------------------------------------------------------------
const isEditing = ref(false);
const removeWorkspace = async () => {
  if (!(await confirm.open({ name: workspace.value!.name }).result)) return;
  if (await attempt("Couldn't delete it", () => $fetch<unknown>(`/api/workspaces/${id}` as string, { method: "DELETE" }))) await navigateTo("/workspaces");
};
const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
</script>

<template>
  <div v-if="workspace" class="space-y-10">
    <header class="space-y-2">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="mr-auto text-2xl font-semibold text-highlighted">{{ workspace.name }}</h1>
        <UButton v-if="workspace.canManage" label="Edit" icon="i-lucide-pencil" color="neutral" variant="ghost" @click="isEditing = true" />
        <UButton v-if="workspace.canManage" icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete this workspace" @click="removeWorkspace" />
        <UButton v-if="isGrasshopper1 && workspace.canManage" :label="building ? 'Building' : 'Build'" icon="i-lucide-hammer" color="neutral" variant="outline" :disabled="!canBuild" :loading="!!building" @click="building ? (isBuildOpen = true) : build()" />
      </div>
      <p v-if="workspace.organisation" class="flex items-center gap-1.5 text-sm text-muted"><UIcon name="i-lucide-building-2" class="size-4" />{{ workspace.organisation }}<template v-if="!workspace.canManage">. Its admins choose the plugins and build it.</template></p>
      <p v-if="workspace.description" class="text-muted">{{ workspace.description }}</p>
    </header>
    <WorkspaceForm v-model:open="isEditing" :workspace="workspace" @saved="(_, arePackagesChanged) => changed(arePackagesChanged)" />

    <WorkspaceUsage ref="usage" :workspace-id="id" />

    <DefinitionList :workspace-id="id" />

    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Runs</h2>
      <RunsTable ref="runs" :workspace-id="id" @ended="usage?.refresh()" />
    </section>

    <section v-if="isGrasshopper1" class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Plugins</h2>
      <div v-if="hasPlugins" class="node-card divide-y divide-default overflow-hidden text-sm">
        <div v-for="item in workspace.packages" :key="item.name" class="flex items-center gap-3 px-4 py-3">
          <UIcon name="i-lucide-package" class="size-4 text-muted" />
          <span class="font-medium">{{ item.name }}</span><span class="text-muted">{{ item.version }} from Yak</span>
        </div>
        <div v-for="plugin in workspace.plugins" :key="plugin.id" class="flex items-center gap-3 px-4 py-2">
          <UIcon name="i-lucide-file-archive" class="size-4 shrink-0 text-muted" />
          <span class="truncate font-medium">{{ plugin.fileName }}</span><span class="shrink-0 text-muted">{{ formatSize(plugin.size) }}</span>
          <UButton v-if="workspace.canManage" icon="i-lucide-trash-2" size="sm" color="neutral" variant="ghost" class="ml-auto" :aria-label="`Delete ${plugin.fileName}`" @click="removePlugin(plugin)" />
        </div>
      </div>
      <p v-else-if="!workspace.canManage" class="text-muted">None yet.</p>
      <UFileUpload
        v-if="workspace.canManage"
        v-model="files"
        multiple
        :preview="false"
        accept=".gha,.zip,.yak"
        class="min-h-32 w-full bg-default"
        icon="i-lucide-upload"
        :disabled="!!uploading"
        :label="uploading ? `Uploading ${uploading}` : 'Drop plugins here'"
        description="A .gha, or a .zip with a .gha and its libraries. At most 50 MB each."
      />
    </section>

    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Components</h2>
      <p class="text-muted">
        The editor shows {{ workspace.templateCount }} components.
        <template v-if="isGrasshopper1 && !workspace.isLibraryCurrent && !building && workspace.canManage">
          {{ hasPlugins ? "Build the workspace to add those of its plugins." : workspace.hasOwnTemplates ? "" : "Build the workspace to add the rest of Grasshopper's." }}
        </template>
        <template v-if="workspace.componentFilter === 'marked'">Of its plugins, only components marked for NodePen are shown.</template>
      </p>
      <div v-for="[library, components] in pluginComponents" :key="library" class="space-y-2">
        <h3 class="font-medium">{{ library || "Other plugins" }}</h3>
        <ul class="flex flex-wrap gap-2">
          <li v-for="component in components" :key="component.guid" class="flex items-center gap-2 rounded-md border border-default bg-default px-2.5 py-1 text-sm" :title="component.description">
            <img v-if="component.icon" :src="`data:image/png;base64,${component.icon}`" alt="" class="size-5">
            {{ component.name }}
          </li>
        </ul>
      </div>
    </section>

    <USlideover v-model:open="isBuildOpen" title="Build" description="It keeps going if you close this">
      <template #body><RunDetails v-if="shownBuild" :key="shownBuild" :run-id="shownBuild" @ended="ended" /></template>
    </USlideover>
  </div>
</template>
