<script setup lang="ts">
import editors from "~~/editors/versions.json";

const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const { data: nodeSets } = useFetch("/api/node-sets", { key: "node-sets" });

const start = ref<"sample" | "empty" | "file">("sample");
const form = reactive({ name: "", nodeSetId: "gh1-starter", editorVersion: editors.versions[0]!.id });
const file = shallowRef<File | null>(null);
const isBusy = ref(false);

const canCreate = computed(() => form.name.trim() && (start.value !== "file" || file.value));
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
  <UModal v-model:open="isOpen" title="New definition" description="You can change the node set and the editor later.">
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
        <UFormField label="Node set"><USelect v-model="form.nodeSetId" class="w-full" :items="nodeSets?.map((set) => ({ label: `${set.name} (${set.templateCount})`, value: set.id })) ?? []" /></UFormField>
        <UFormField label="Editor"><USelect v-model="form.editorVersion" class="w-full" :items="editors.versions.map((version) => ({ label: version.label, description: version.description, value: version.id }))" /></UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="new-definition" label="Create" :disabled="!canCreate" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
