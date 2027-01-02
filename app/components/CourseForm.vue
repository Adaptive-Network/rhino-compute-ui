<script setup lang="ts">
import { DEFAULT_DAILY_RUNS, DEFAULT_INCLUDED_RUNS, MAX_DAILY_RUNS, MAX_INCLUDED_RUNS } from "#shared/courses";
import { GLOBAL_ORGANISATION } from "#shared/roles";

/** Adds a course, or changes `course`. */
const props = defineProps<{ course?: { id: string; title: string; description: string; dailyRuns: number; includedRuns: number | null; isOpen: boolean; hasCohorts: boolean; organisation: string | null } }>();
const emit = defineEmits<{ saved: [id: string] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const { can } = useUser();
const form = reactive({ title: "", description: "", dailyRuns: DEFAULT_DAILY_RUNS, includedRuns: null as number | null, isOpen: true, hasCohorts: false, organisationId: null as string | null });
const isBusy = ref(false);
watch(isOpen, (value) => value && Object.assign(form, { title: props.course?.title ?? "", description: props.course?.description ?? "", dailyRuns: props.course?.dailyRuns ?? DEFAULT_DAILY_RUNS, includedRuns: props.course?.includedRuns ?? null, isOpen: props.course?.isOpen ?? true, hasCohorts: props.course?.hasCohorts ?? false, organisationId: null }));

const isGlobal = computed(() => (props.course ? !props.course.organisation : !form.organisationId));
const audiences = computed(() => [
  isGlobal.value ? { value: "open", label: "Anyone", description: "The course is in the public library once you publish it" } : { value: "open", label: "Members of the organisation", description: "They find it under Courses once you publish it" },
  { value: "invited", label: "Only people you invite", description: `With the course's link${form.hasCohorts ? " or in a cohort" : ""}. Who has joined already stays` },
]);
const audience = computed({ get: () => (form.isOpen ? "open" : "invited"), set: (value) => (form.isOpen = value === "open") });

const payers = [
  { value: "student", label: "Each student", description: "Every run counts towards the person who started it" },
  { value: "course", label: "Some come with the course", description: "Each student gets a number of runs on your spend. After those, they pay for their own" },
];
const payer = computed({ get: () => (form.includedRuns === null ? "student" : "course"), set: (value) => (form.includedRuns = value === "student" ? null : (props.course?.includedRuns ?? DEFAULT_INCLUDED_RUNS)) });

async function save() {
  isBusy.value = true;
  try {
    const { id } = await $fetch<{ id: string }>((props.course ? `/api/courses/${props.course.id}` : "/api/courses") as string, { method: props.course ? "PUT" : "POST", body: { ...form } });
    isOpen.value = false;
    emit("saved", id);
  } catch (e) {
    toast.add({ title: "Couldn't save the course", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" :title="course ? 'Edit course' : 'New course'" description="Students see its title and description before they join.">
    <template #body>
      <form id="course" class="space-y-4" @submit.prevent="save">
        <UFormField label="Title"><UInput v-model="form.title" autofocus class="w-full" maxlength="200" placeholder="Introduction to Grasshopper" /></UFormField>
        <UFormField label="Description" hint="Optional"><UTextarea v-model="form.description" class="w-full" :rows="3" maxlength="2000" /></UFormField>
        <PlaceSelect v-if="!course" v-model="form.organisationId" :own="can.teach.value ? { label: GLOBAL_ORGANISATION.label, description: 'Anyone can find it once it is published' } : undefined" help="Its members can join the course, and people you invite. Its definitions come from the organisation's workspaces." />
        <URadioGroup v-model="audience" legend="Who can join" :items="audiences" />
        <USwitch v-model="form.hasCohorts" label="Teach it in cohorts" description="For groups with their own dates, class list and instructors, such as a term" />
        <UFormField label="Runs per day" help="How often each student can run their definitions in this course in a day."><UInputNumber v-model="form.dailyRuns" :min="1" :max="MAX_DAILY_RUNS" class="w-36" /></UFormField>
        <URadioGroup v-model="payer" legend="Who pays for runs" :items="payers" />
        <UFormField v-if="form.includedRuns !== null" label="Runs for each student" help="In the whole course, not per day. Students who have joined already keep what they got."><UInputNumber v-model="form.includedRuns" :min="1" :max="MAX_INCLUDED_RUNS" class="w-36" /></UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="course" label="Save" :disabled="!form.title.trim()" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
