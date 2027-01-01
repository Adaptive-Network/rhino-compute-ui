<script setup lang="ts">
import { MAX_CLASS, parseClassList } from "#shared/class-list";

/** Adds many people to a class list at once, from pasted text or a CSV file. */
const props = defineProps<{ cohortId: string; streams: { id: string; name: string }[] }>();
const emit = defineEmits<{ saved: [] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const text = ref("");
const input = useTemplateRef<HTMLInputElement>("input");
const isBusy = ref(false);
const MOST_SHOWN = 5;
const MAX_BYTES = 2_000_000;
const found = computed(() => parseClassList(text.value));
/** The stream of each person, as far as the cohort has one by that name. */
const people = computed(() => found.value.people.map(({ stream, ...person }) => ({ ...person, stream, streamId: props.streams.find(({ name }) => name.toLowerCase() === stream.toLowerCase())?.id ?? null })));
const unknownStreams = computed(() => (props.streams.length ? [...new Set(people.value.filter((person) => person.stream && !person.streamId).map((person) => person.stream))] : []));
watch(isOpen, (value) => { if (value) text.value = ""; });

async function read(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  // So that choosing the same file again counts as a change.
  const content = file && file.size <= MAX_BYTES ? await file.text() : null;
  field.value = "";
  if (content !== null) text.value = content;
  else if (file) toast.add({ title: "That file is too large", description: "A class list is a CSV file of at most 2 MB.", color: "error" });
}
async function save() {
  isBusy.value = true;
  try {
    const { added } = await $fetch<{ added: number }>(`/api/cohorts/${props.cohortId}/people` as string, { method: "POST", body: { people: people.value.map(({ email, name, streamId }) => ({ email, name, streamId })) } });
    toast.add({ title: added === 1 ? "Added 1 student" : `Added ${added} students`, description: "No email is sent. They find the cohort under Courses after signing in.", color: "success" });
    isOpen.value = false;
    emit("saved");
  } catch (e) {
    toast.add({ title: "Couldn't add them", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" title="Add students" description="Paste addresses or cells from a spreadsheet, or open a CSV from your student system.">
    <template #body>
      <form id="class-list" class="space-y-4" @submit.prevent="save">
        <UFormField label="Students"><UTextarea v-model="text" autofocus class="w-full font-mono text-sm" :rows="7" placeholder="Name, Email&#10;Ada Lovelace, ada@example.edu" /></UFormField>
        <UButton label="Open a CSV file" icon="i-lucide-file-up" color="neutral" variant="outline" @click="input?.click()" />
        <input ref="input" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" class="hidden" aria-label="CSV file" @change="read">
        <div v-if="text.trim()" class="space-y-2 text-sm" aria-live="polite">
          <p class="font-medium text-highlighted">{{ found.people.length === 1 ? "1 student" : `${found.people.length} students` }} found</p>
          <ul class="text-muted">
            <li v-for="person in people.slice(0, MOST_SHOWN)" :key="person.email" class="truncate">{{ [person.name, person.email, person.streamId && person.stream].filter(Boolean).join(", ") }}</li>
            <li v-if="found.people.length > MOST_SHOWN">and {{ found.people.length - MOST_SHOWN }} more</li>
          </ul>
          <UAlert v-if="found.skipped.length" color="warning" variant="subtle" :title="found.skipped.length === 1 ? '1 line has no email address' : `${found.skipped.length} lines have no email address`" :description="found.skipped.slice(0, 3).join(' · ').slice(0, 200)" />
          <UAlert v-if="unknownStreams.length" color="warning" variant="subtle" title="Some streams don't exist in this cohort" :description="`Their students are added without one: ${unknownStreams.slice(0, 5).join(', ').slice(0, 200)}`" />
          <p v-if="found.people.length > MAX_CLASS" class="text-error">A cohort can have at most {{ MAX_CLASS }} students.</p>
        </div>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="class-list" label="Add to the class list" :disabled="!found.people.length || found.people.length > MAX_CLASS" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
