<script setup lang="ts">
import { ConfirmDelete } from "#components";

/** The streams of a cohort, each with the one tutor who looks after its students. */
type Stream = { id: string; name: string; tutor: string | null };
const props = defineProps<{ cohortId: string; streams: Stream[]; people: { streamId: string | null }[]; canManage: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const url = `/api/cohorts/${props.cohortId}/streams` as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const isOpen = ref(false);
const isBusy = ref(false);
const form = reactive({ id: "", name: "", tutor: "" });
const sizeOf = (id: string | null) => props.people.filter((person) => person.streamId === id).length;
const unsorted = computed(() => (props.streams.length ? sizeOf(null) : 0));
function edit(stream?: Stream) {
  Object.assign(form, { id: stream?.id ?? "", name: stream?.name ?? "", tutor: stream?.tutor ?? "" });
  isOpen.value = true;
}
async function save() {
  isBusy.value = true;
  try {
    await $fetch<unknown>(url, { method: form.id ? "PUT" : "POST", body: { ...form, id: form.id || undefined } });
    isOpen.value = false;
    emit("changed");
  } catch (e) {
    toast.add({ title: "Couldn't save the stream", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
async function remove({ id, name }: Stream) {
  if (!(await confirm.open({ name, description: "Its students stay in the cohort without a stream, and its tutor no longer sees them." }).result)) return;
  try {
    await $fetch<unknown>(url, { method: "DELETE", body: { id } });
  } catch (e) {
    toast.add({ title: "Couldn't delete it", description: errorText(e), color: "error" });
  }
  emit("changed");
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Streams</h2>
        <p class="text-muted">A tutor sees and helps only the students in their own stream. Instructors see every stream.</p>
      </div>
      <UButton v-if="canManage" label="New stream" icon="i-lucide-plus" color="neutral" variant="outline" @click="edit()" />
    </div>
    <ul v-if="streams.length" class="node-card divide-y divide-default">
      <li v-for="stream in streams" :key="stream.id" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <div class="min-w-0 flex-1">
          <h3 class="truncate font-medium text-highlighted">{{ stream.name }}</h3>
          <p class="truncate text-sm text-muted">Tutor: {{ stream.tutor ?? "unknown" }}</p>
        </div>
        <span class="text-sm tabular-nums">{{ sizeOf(stream.id) === 1 ? "1 student" : `${sizeOf(stream.id)} students` }}</span>
        <div v-if="canManage" class="flex">
          <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" :aria-label="`Edit ${stream.name}`" @click="edit(stream)" />
          <UButton icon="i-lucide-trash-2" color="error" variant="ghost" :aria-label="`Delete ${stream.name}`" @click="remove(stream)" />
        </div>
      </li>
    </ul>
    <p v-else class="node-card px-6 py-8 text-center text-muted">There are no streams yet.</p>
    <p v-if="unsorted" class="text-sm text-muted">{{ unsorted === 1 ? "1 student isn't" : `${unsorted} students aren't` }} in a stream. Choose one for them in the class list.</p>

    <UModal v-model:open="isOpen" :title="form.id ? 'Edit stream' : 'New stream'" description="The tutor has to be a member of the organisation, with any role.">
      <template #body>
        <form id="stream" class="space-y-4" @submit.prevent="save">
          <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" maxlength="200" placeholder="Monday 10:00" required /></UFormField>
          <UFormField label="Email of the tutor"><UInput v-model="form.tutor" type="email" class="w-full" required /></UFormField>
        </form>
      </template>
      <template #footer>
        <UButton type="submit" form="stream" label="Save" :disabled="!form.name.trim() || !form.tutor.trim()" :loading="isBusy" />
        <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
      </template>
    </UModal>
  </section>
</template>
