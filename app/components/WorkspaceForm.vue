<script setup lang="ts">
import type { ComponentFilter, Package } from "#shared/runs";

type Editable = { id: string; name: string; description: string; language: "gh" | "ghz"; packages: Package[]; componentFilter: ComponentFilter; hasOwnTemplates: boolean };
/** Adds a workspace, or changes `workspace`. */
const props = defineProps<{ workspace?: Editable }>();
const emit = defineEmits<{ saved: [id: string, arePackagesChanged: boolean] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();

const toLines = (list: Package[] = []) => list.map((item) => `${item.name} ${item.version}`).join("\n");
const form = reactive({ name: "", description: "", language: "gh" as "gh" | "ghz", packages: "", componentFilter: "all" as ComponentFilter, hasOwnTemplates: false, organisationId: null as string | null });
const file = shallowRef<File | null>(null);
const isBusy = ref(false);
watch(isOpen, (value) => {
  if (!value) return;
  const { name = "", description = "", language = "gh", packages, componentFilter = "all", hasOwnTemplates = false } = props.workspace ?? {};
  Object.assign(form, { name, description, language, packages: toLines(packages), componentFilter, hasOwnTemplates, organisationId: null });
  file.value = null;
});

/** One package per line, as `name version`. */
const packages = computed(() => form.packages.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
  const [name = "", version = "", ...rest] = line.split(/\s+/);
  return { name, version, isValid: !!version && !rest.length };
}));
const badLine = computed(() => packages.value.findIndex((item) => !item.isValid));
const needsFile = computed(() => form.hasOwnTemplates && !props.workspace?.hasOwnTemplates && !file.value);

async function save() {
  isBusy.value = true;
  try {
    const { name, description, language, componentFilter } = form;
    const templates = !form.hasOwnTemplates ? null : file.value ? JSON.parse(await file.value.text()) : undefined;
    const list = packages.value.map(({ name, version }) => ({ name, version }));
    const body = { name, description, language, componentFilter, templates, packages: list };
    const { id } = props.workspace
      ? await $fetch<{ id: string }>(`/api/workspaces/${props.workspace.id}` as string, { method: "PUT", body })
      : await $fetch<{ id: string }>("/api/workspaces" as string, { method: "POST", body: { ...body, organisationId: form.organisationId } });
    isOpen.value = false;
    emit("saved", id, toLines(list) !== toLines(props.workspace?.packages));
  } catch (e) {
    toast.add({ title: "Couldn't save the workspace", description: e instanceof SyntaxError ? "That file isn't JSON" : errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" :title="workspace ? `Edit ${workspace.name}` : 'New workspace'" description="Every workspace has Grasshopper's own components. Add packages for more.">
    <template #body>
      <form id="workspace" class="space-y-4" @submit.prevent="save">
        <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" maxlength="200" /></UFormField>
        <UFormField label="Description" hint="Optional"><UInput v-model="form.description" class="w-full" /></UFormField>
        <PlaceSelect v-if="!workspace" v-model="form.organisationId" :own="{ label: 'Just you', description: 'Nobody else can use it' }" help="Its instructors can use the workspace. You pay for its builds and storage, and everyone for their own runs." />
        <UFormField v-if="!workspace" label="Grasshopper version">
          <URadioGroup v-model="form.language" orientation="horizontal" :items="[{ label: 'Grasshopper 1', value: 'gh' }, { label: 'Grasshopper 2 (edit only)', value: 'ghz' }]" />
        </UFormField>
        <template v-if="form.language === 'gh'">
          <UFormField label="Yak packages" hint="Optional" :error="badLine === -1 ? undefined : `Line ${badLine + 1} needs a name and a version`" :help="workspace ? 'One per line, such as Pufferfish 3.0.0' : 'One per line, such as Pufferfish 3.0.0. You can upload other plugins next.'">
            <UTextarea v-model="form.packages" :rows="3" class="w-full" />
          </UFormField>
          <UFormField label="Plugin components">
            <URadioGroup v-model="form.componentFilter" :items="[{ label: 'Show all', value: 'all' }, { label: 'Show only those marked for NodePen', description: 'Components with NodePen as a keyword', value: 'marked' }]" />
          </UFormField>
        </template>
        <UCheckbox v-model="form.hasOwnTemplates" label="Choose the Grasshopper components with a file" description="Use a JSON list of NodePen templates instead of all default components" />
        <UFileUpload v-if="form.hasOwnTemplates" v-model="file" accept="application/json,.json" class="w-full" :label="workspace?.hasOwnTemplates ? 'Drop a file to replace the current list' : 'Drop the JSON file here'" />
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="workspace" label="Save" :disabled="!form.name.trim() || badLine !== -1 || needsFile" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
