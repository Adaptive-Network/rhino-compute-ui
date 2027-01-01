<script setup lang="ts">
import type { NodePenDocument } from "#shared/nodepen";

type Start = "copy" | "sample" | "empty" | "file";
const props = withDefaults(defineProps<{
  workspaceId?: string;
  /** No choice of workspace: it has to be `workspaceId`. */
  isWorkspaceFixed?: boolean;
  /** Only workspaces of this organisation, or with `null` only the user's own. */
  organisationId?: string | null;
  /** What to suggest. */
  name?: string;
  from?: Start;
  /** A definition to offer a copy of. */
  copyOf?: { id: string; label: string };
  /** Instead of opening the new definition. */
  onCreated?: (id: string) => Promise<unknown>;
}>(), { workspaceId: "", name: "", from: "sample", organisationId: undefined, copyOf: undefined, onCreated: undefined });
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const { data: all } = useFetch("/api/workspaces", { key: "workspaces" });
const workspaces = computed(() => all.value?.filter((workspace) => props.organisationId === undefined || workspace.organisationId === props.organisationId));

const start = ref<Start>(props.from);
const form = reactive({ name: "", workspaceId: "" });
const file = shallowRef<File | null>(null);
const starts = computed(() => [
  ...(props.copyOf ? [{ label: props.copyOf.label, value: "copy" }] : []),
  { label: "Sample", value: "sample" }, { label: "Empty canvas", value: "empty" }, { label: "NodePen file", value: "file" },
]);
// What is suggested can have changed since the last time.
watch(isOpen, (open) => {
  if (!open) return;
  start.value = props.from;
  file.value = null;
  Object.assign(form, { name: props.name, workspaceId: props.workspaceId });
}, { immediate: true });
// The first workspace is the one that every user starts with.
watch([workspaces, isOpen], ([list]) => (form.workspaceId ||= list?.[0]?.id ?? ""), { immediate: true });
const isBusy = ref(false);

const canCreate = computed(() => form.name.trim() && form.workspaceId && (start.value !== "file" || file.value));
watch(file, (value) => {
  if (value && !form.name) form.name = value.name.replace(/\.json$/i, "");
});

async function create() {
  isBusy.value = true;
  try {
    const document = start.value === "file" ? JSON.parse(await file.value!.text())
      : start.value === "copy" ? (await $fetch<{ document: NodePenDocument }>(`/api/definitions/${props.copyOf!.id}` as string)).document : undefined;
    const { id } = await $fetch("/api/definitions", { method: "POST", body: { ...form, sample: start.value === "sample", document } }) as { id: string };
    isOpen.value = false;
    await (props.onCreated ? props.onCreated(id) : navigateTo(`/definitions/${id}`));
  } catch (e) {
    toast.add({ title: "Couldn't create it", description: e instanceof SyntaxError ? "That file isn't JSON" : errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" title="New definition" :description="isWorkspaceFixed ? undefined : 'You can change the workspace later.'">
    <template #body>
      <form id="new-definition" class="space-y-4" @submit.prevent="create">
        <UFormField label="Start from">
          <URadioGroup v-model="start" orientation="horizontal" :ui="{ fieldset: 'flex-wrap gap-x-4' }" :items="starts" />
        </UFormField>
        <UFormField v-if="start === 'file'" label="File" help="The JSON of a NodePen document"><UFileUpload v-model="file" accept="application/json,.json" class="w-full" /></UFormField>
        <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" placeholder="Facade panels" maxlength="200" /></UFormField>
        <UFormField v-if="!isWorkspaceFixed" label="Workspace" :help="workspaces?.length ? undefined : 'Make a workspace for this course\'s organisation first.'"><USelect v-model="form.workspaceId" class="w-full" :items="workspaces?.map((workspace) => ({ label: `${workspace.name} (${workspace.templateCount} components)`, value: workspace.id })) ?? []" /></UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="new-definition" label="Create" :disabled="!canCreate" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
