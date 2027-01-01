<script setup lang="ts">
import { ConfirmDelete } from "#components";

const id = useRoute().params.id as string;
const url = `/api/cohorts/${id}` as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { data: cohort, error, refresh } = await useFetch(`/api/cohorts/${id}`, { key: `cohort-${id}`, getCachedData: () => undefined });
if (!cohort.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: error.value ? errorText(error.value) : "Cohort not found", fatal: true });
usePage(() => ({ title: cohort.value?.name ?? "Cohort", parent: { label: cohort.value?.course ?? "Course", to: `/courses/${cohort.value?.courseId}` }, courseId: cohort.value?.courseId }));

const isEditing = ref(false);
const isAdding = ref(false);
const isBusy = ref(false);
async function attempt(title: string, action: () => Promise<unknown>) {
  if (isBusy.value) return false;
  isBusy.value = true;
  try {
    await action();
    return true;
  } catch (e) {
    toast.add({ title, description: errorText(e), color: "error" });
    return false;
  } finally {
    isBusy.value = false;
    await refresh();
  }
}
const send = (path: string, method: "POST" | "PUT" | "DELETE", body?: Record<string, unknown>) => $fetch<unknown>(`${url}${path}`, { method, body });

async function remove() {
  if (!(await confirm.open({ name: cohort.value!.name, description: "Its class list and link go too. Students keep their work, but lose the course unless they can join it on their own." }).result)) return;
  try {
    await send("", "DELETE");
    await navigateTo(`/courses/${cohort.value!.courseId}`);
  } catch (e) {
    toast.add({ title: "Couldn't delete it", description: errorText(e), color: "error" });
  }
}

// ---- Students -------------------------------------------------------------------------------------------
const people = computed(() => cohort.value?.people ?? []);
const blocked = computed(() => people.value.filter((person) => !person.canSignIn && !person.hasJoined).length);
const statusOf = (person: { hasJoined: boolean; canSignIn: boolean }) =>
  person.hasJoined ? { label: "Joined", color: "success" as const } : person.canSignIn ? { label: "Not joined yet", color: "neutral" as const } : { label: "Can't sign in yet", color: "warning" as const };
async function removePerson(person: { email: string; name: string; hasJoined: boolean }) {
  if (person.hasJoined && !(await confirm.open({ name: person.name || person.email, action: "Remove", description: "They lose the course. Their work and progress come back if they join again." }).result)) return;
  await attempt("Couldn't remove them", () => send("/people", "DELETE", { email: person.email }));
}

// ---- Streams --------------------------------------------------------------------------------------------
const NONE = "none";
const streams = computed(() => cohort.value?.streams ?? []);
const streamChoices = computed(() => [{ value: NONE, label: "No stream" }, ...streams.value.map(({ id, name }) => ({ value: id, label: name }))]);
const setStream = (person: { email: string }, value: string) => attempt("Couldn't change the stream", () => send("/people", "PUT", { email: person.email, streamId: value === NONE ? null : value }));

// ---- The link -------------------------------------------------------------------------------------------
const link = computed(() => (cohort.value?.joinCode ? `${window.location.origin}/join/${cohort.value.joinCode}` : ""));
const setLink = (isOn: boolean) => attempt("Couldn't change the link", () => send("/link", "PUT", { isOn }));
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    toast.add({ title: "Copied the link", color: "success" });
  } catch {
    toast.add({ title: "Couldn't copy it", description: "Select the link and copy it yourself.", color: "error" });
  }
}

// ---- Instructors ----------------------------------------------------------------------------------------
const email = ref("");
const addInstructor = async () => { if (await attempt("Couldn't add them", () => send("/instructors", "POST", { email: email.value }))) email.value = ""; };
</script>

<template>
  <div v-if="cohort" class="space-y-10">
    <header class="space-y-2">
      <UButton :to="`/courses/${cohort.courseId}`" :label="cohort.course" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
      <div class="flex flex-wrap items-center gap-2">
        <div class="mr-auto">
          <h1 class="flex items-center gap-3 text-2xl font-semibold text-highlighted">{{ cohort.name }} <CohortStateBadge :cohort="cohort" /></h1>
          <p class="text-muted">{{ formatDates(cohort) }}</p>
        </div>
        <div v-if="cohort.canManage" class="flex items-center gap-2">
          <UButton label="Edit" icon="i-lucide-pencil" color="neutral" variant="ghost" @click="isEditing = true" />
          <UButton icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete this cohort" @click="remove" />
        </div>
      </div>
    </header>
    <CohortForm v-if="cohort.canManage" v-model:open="isEditing" :course-id="cohort.courseId" :cohort="cohort" @saved="refresh()" />
    <UAlert v-if="!cohort.isPublished" color="info" variant="subtle" title="The course is a draft" description="You can prepare the class list now. Students can join once the course is published." />

    <section class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-semibold text-highlighted">Class list</h2>
        <UButton label="Add students" icon="i-lucide-user-plus" @click="isAdding = true" />
      </div>
      <ClassListForm v-model:open="isAdding" :cohort-id="id" :streams="streams" @saved="refresh()" />
      <UAlert v-if="blocked" color="warning" variant="subtle" :title="blocked === 1 ? '1 student can\'t sign in yet' : `${blocked} students can't sign in yet`" description="Ask who runs this app to add their addresses, or your school's whole domain, to ALLOWED_EMAILS." />
      <ul v-if="people.length" class="node-card divide-y divide-default">
        <li v-for="person in people" :key="person.email" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <div class="w-full min-w-0 sm:w-auto sm:flex-1">
            <p class="truncate font-medium text-highlighted">{{ person.name || person.email }}</p>
            <p v-if="person.name" class="truncate text-sm text-muted">{{ person.email }}</p>
          </div>
          <USelect v-if="streams.length" :model-value="person.streamId ?? NONE" :items="streamChoices" :disabled="isBusy" size="sm" class="w-40" :aria-label="`Stream of ${person.name || person.email}`" @update:model-value="(value) => setStream(person, value as string)" />
          <UBadge v-bind="statusOf(person)" variant="subtle" />
          <UButton icon="i-lucide-user-minus" color="neutral" variant="ghost" class="max-sm:ml-auto" :aria-label="`Remove ${person.name || person.email}`" @click="removePerson(person)" />
        </li>
      </ul>
      <p v-else class="node-card px-6 py-12 text-center text-muted">Nobody is on the list yet. Add students, or share a join link.</p>
    </section>

    <CohortStreams v-if="cohort.hasStreams && (cohort.canManage || streams.length)" :cohort-id="id" :streams="streams" :people="people" :can-manage="cohort.canManage" @changed="refresh()" />

    <section class="space-y-4">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Join link</h2>
        <p class="text-muted">Anyone who has it and can sign in joins this cohort, and is on the class list from then on.</p>
      </div>
      <div v-if="link" class="flex flex-wrap gap-2">
        <UInput :model-value="link" readonly class="min-w-56 flex-1" aria-label="Join link" />
        <UButton label="Copy" icon="i-lucide-copy" @click="copy" />
        <UButton label="New link" color="neutral" variant="outline" :disabled="isBusy" @click="setLink(true)" />
        <UButton label="Turn off" color="neutral" variant="ghost" :disabled="isBusy" @click="setLink(false)" />
      </div>
      <UButton v-else label="Make a link" icon="i-lucide-link" color="neutral" variant="outline" :disabled="isBusy" @click="setLink(true)" />
    </section>

    <section v-if="cohort.canManage || cohort.instructors.length" class="space-y-4">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Instructors</h2>
        <p class="text-muted">They see this cohort's students with their work and spend, and keep its class list. They can't change the course.</p>
      </div>
      <ul v-if="cohort.instructors.length" class="node-card divide-y divide-default">
        <li v-for="person in cohort.instructors" :key="person.id" class="flex items-center gap-4 px-4 py-2">
          <span class="min-w-0 flex-1 truncate">{{ person.email }}</span>
          <UButton v-if="cohort.canManage" icon="i-lucide-user-minus" color="neutral" variant="ghost" :aria-label="`Remove ${person.email}`" @click="attempt('Couldn\'t remove them', () => send('/instructors', 'DELETE', { userId: person.id }))" />
        </li>
      </ul>
      <form v-if="cohort.canManage" class="flex flex-wrap items-end gap-3" @submit.prevent="addInstructor">
        <UFormField label="Email of an instructor" class="min-w-56 flex-1"><UInput v-model="email" type="email" class="w-full" required /></UFormField>
        <UButton type="submit" label="Add" color="neutral" variant="outline" :disabled="isBusy" />
      </form>
    </section>
  </div>
</template>
