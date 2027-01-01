<script setup lang="ts">
import editors from "~~/editors/versions.json";

const props = defineProps<{ workspaceId?: string }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const { data: workspaces } = useFetch("/api/workspaces", { key: "workspaces" });

const start = ref<"sample" | "empty" | "file">("sample");
const form = reactive({ name: "", workspaceId: props.workspaceId ?? "", editorVersion: editors.versions[0]!.id });
// The first workspace is the one that every user starts with.
watch(workspaces, (list) => (form.workspaceId ||= list?.[0]?.id ?? ""), { immediate: true });
const file = shallowRef<File | null>(null);
const isBusy = ref(false);

const canCreate = computed(() => form.name.trim() && form.workspaceId && (start.value !== "file" || file.value));
watch(file, (value) => {
  if (value && !form.name) form.name = value.name.replace(/\.json$/i, "");
});

async function create() {
  isBusy.value = true;
  try {
    const document = start.value === "file" ? JSON.parse(await file.value!.text()) : undefined;
    const { id } = await $fetch("/api/definitions", { method: "POST", body: { ...form, sample: start.value === "sample", document } }) as { id: string };
    isOpen.value = false;
    await navigateTo(`/definitions/${id}`);
  } catch (e) {
    toast.add({ title: "Couldn't create it", description: e instanceof SyntaxError ? "That file isn't JSON" : errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" title="New definition" description="You can change the workspace and the editor later.">
    <template #body>
      <form id="new-definition" class="space-y-4" @submit.prevent="create">
        <UFormField label="Start from">
          <URadioGroup
            v-model="start"
            orientation="horizontal"
            :items="[{ label: 'Sample', value: 'sample' }, { label: 'Empty canvas', value: 'empty' }, { label: 'NodePen file', value: 'file' }]"
          />
        </UFormField>
        <UFormField v-if="start === 'file'" label="File" help="The JSON of a NodePen document"><UFileUpload v-model="file" accept="application/json,.json" class="w-full" /></UFormField>
        <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" placeholder="Facade panels" maxlength="200" /></UFormField>
        <UFormField label="Workspace"><USelect v-model="form.workspaceId" class="w-full" :items="workspaces?.map((workspace) => ({ label: `${workspace.name} (${workspace.templateCount} components)`, value: workspace.id })) ?? []" /></UFormField>
        <UFormField label="Editor"><USelect v-model="form.editorVersion" class="w-full" :items="editors.versions.map((version) => ({ label: version.label, description: version.description, value: version.id }))" /></UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="new-definition" label="Create" :disabled="!canCreate" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
