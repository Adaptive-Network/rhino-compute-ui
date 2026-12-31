<script setup lang="ts">
import type { Package } from "#shared/runs";

type Editable = { id: string; name: string; description: string; packages: Package[] };
/** Adds a node set, or changes `set`. */
const props = defineProps<{ set?: Editable }>();
const emit = defineEmits<{ saved: [] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();

const form = reactive({ name: "", description: "", language: "gh" as "gh" | "ghz", packages: "" });
const file = shallowRef<File | null>(null);
const isBusy = ref(false);
watch(isOpen, (value) => {
  if (!value) return;
  Object.assign(form, { name: props.set?.name ?? "", description: props.set?.description ?? "", language: "gh", packages: props.set?.packages.map((p) => `${p.name} ${p.version}`).join("\n") ?? "" });
  file.value = null;
});

/** One package per line, as `name version`. */
const packages = computed(() => form.packages.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
  const [name = "", version = "", ...rest] = line.split(/\s+/);
  return { name, version, isValid: !!version && !rest.length };
}));
const badLine = computed(() => packages.value.findIndex((item) => !item.isValid));

async function save() {
  isBusy.value = true;
  try {
    const templates = file.value ? JSON.parse(await file.value.text()) : undefined;
    const body = { ...form, templates, packages: packages.value.map(({ name, version }) => ({ name, version })) };
    if (props.set) await $fetch<unknown>(`/api/node-sets/${props.set.id}`, { method: "PUT" as const, body });
    else await $fetch("/api/node-sets", { method: "POST", body });
    isOpen.value = false;
    emit("saved");
  } catch (e) {
    toast.add({ title: "Couldn't save the node set", description: e instanceof SyntaxError ? "That file isn't JSON" : errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" :title="set ? `Edit ${set.name}` : 'New node set'" description="The components an editor offers, and the plugins a sandbox needs to run them.">
    <template #body>
      <form id="node-set" class="space-y-4" @submit.prevent="save">
        <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" maxlength="200" /></UFormField>
        <UFormField label="Description"><UInput v-model="form.description" class="w-full" /></UFormField>
        <UFormField v-if="!set" label="Grasshopper version">
          <URadioGroup v-model="form.language" orientation="horizontal" :items="[{ label: 'Grasshopper 1', value: 'gh' }, { label: 'Grasshopper 2 (edit only)', value: 'ghz' }]" />
        </UFormField>
        <UFormField label="Templates" :help="set ? 'Leave this empty to keep the current ones.' : 'A JSON list of NodePen templates.'">
          <UFileUpload v-model="file" accept="application/json,.json" class="w-full" />
        </UFormField>
        <UFormField label="Yak packages" hint="Optional" :error="badLine === -1 ? undefined : `Line ${badLine + 1} needs a name and a version`" help="One per line, such as Pufferfish 3.0.0">
          <UTextarea v-model="form.packages" :rows="3" class="w-full" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="node-set" label="Save" :disabled="!form.name.trim() || badLine !== -1 || (!set && !file)" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
