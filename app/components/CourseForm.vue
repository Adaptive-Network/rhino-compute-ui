<script setup lang="ts">
import { DEFAULT_DAILY_RUNS, DEFAULT_INCLUDED_RUNS, MAX_DAILY_RUNS, MAX_INCLUDED_RUNS } from "#shared/courses";
import { GLOBAL_ORGANISATION } from "#shared/roles";

/** Adds a course, or changes `course`. */
const props = defineProps<{ course?: { id: string; title: string; description: string; dailyRuns: number; includedRuns: number | null; isOpen: boolean } }>();
const emit = defineEmits<{ saved: [id: string] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const { can } = useUser();
const form = reactive({ title: "", description: "", dailyRuns: DEFAULT_DAILY_RUNS, includedRuns: null as number | null, isOpen: true, organisationId: null as string | null });
const isBusy = ref(false);
watch(isOpen, (value) => value && Object.assign(form, { title: props.course?.title ?? "", description: props.course?.description ?? "", dailyRuns: props.course?.dailyRuns ?? DEFAULT_DAILY_RUNS, includedRuns: props.course?.includedRuns ?? null, isOpen: props.course?.isOpen ?? true, organisationId: null }));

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
        <PlaceSelect v-if="!course" v-model="form.organisationId" :own="can.teach.value ? { label: GLOBAL_ORGANISATION.label, description: 'Everyone in the app can find it once it is published' } : undefined" help="Only its members can see and join the course. Its definitions come from the organisation's workspaces." />
        <USwitch v-model="form.isOpen" label="Students can join on their own" :description="form.isOpen ? 'Anyone that the course is for finds it under Courses.' : 'Students only come through a cohort. Those without one lose the course until they join one.'" />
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
