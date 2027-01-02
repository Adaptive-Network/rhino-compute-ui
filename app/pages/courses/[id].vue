<script setup lang="ts">
import { ConfirmDelete } from "#components";
import { cohortState } from "#shared/cohorts";
import { type CourseItem, nextStep, stepsIn } from "#shared/courses";

const id = useRoute().params.id as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { data: course, error, refresh } = await useFetch(`/api/courses/${id}`, { key: `course-${id}`, getCachedData: () => undefined });
if (!course.value) throw createError({ statusCode: error.value?.status ?? 500, statusMessage: errorText(error.value), fatal: true });
usePage(() => ({ title: course.value?.title ?? "Course", parent: { label: "Courses", to: "/" }, courseId: id }));

const tree = computed(() => (course.value?.tree ?? []) as CourseItem[]);
const steps = computed(() => stepsIn(tree.value));
const doneCount = computed(() => steps.value.filter((step) => step.state === "done").length);
const next = computed(() => nextStep(steps.value));
const isStaff = computed(() => !!course.value && (course.value.isTaught || course.value.isAssisted));
/** The student's own, with what its dates mean for them. */
const state = computed(() => (!isStaff.value && course.value?.cohort ? cohortState(course.value.cohort) : null));
const canOpen = computed(() => isStaff.value || (course.value?.isEnrolled && state.value !== "upcoming"));
const { data: cohorts } = await useFetch(`/api/courses/${id}/cohorts`, { key: `cohorts-${id}`, getCachedData: () => undefined, immediate: isStaff.value, default: () => [] });
/** Cohorts that are theirs as a whole. A tutor has only streams. */
const taught = computed(() => cohorts.value.filter((cohort) => cohort.canTeach));
/** Who only teaches cohorts or streams sees one of those at a time, and never everyone. */
const ALL = "all";
const choices = computed(() => [...(course.value?.isTaught ? [{ value: ALL, label: "All students" }] : []), ...cohorts.value.flatMap(({ id, name, canTeach, streams }) => [
  ...(canTeach ? [{ value: id, label: name }] : []),
  ...streams.map((stream) => ({ value: stream.id, label: `${name}, ${stream.name}`, isStream: true })),
])]);
const shown = ref(choices.value[0]?.value ?? ALL);
const group = computed(() => (shown.value === ALL ? {} : choices.value.some((choice) => "isStream" in choice && choice.value === shown.value) ? { streamId: shown.value } : { cohortId: shown.value }));
/** Who pays for a student's runs, if that isn't simply the student. */
const runsText = computed(() => {
  const { quota, includedRuns, isEnrolled } = course.value!;
  if (isStaff.value) return "";
  if (!isEnrolled) return includedRuns === null ? "" : `${formatRuns(includedRuns)} included. After those, you pay for your own.`;
  if (!quota) return "";
  return quota.used < quota.runs ? `${quota.runs - quota.used} of ${quota.runs} included runs left. After those, you pay for your own.` : `You have used the ${formatRuns(quota.runs)} that came with this course, so you pay for your own now.`;
});
const isEditing = ref(false);
const isBusy = ref(false);

/** One change at a time, and then what the server made of it. */
async function change(action: () => Promise<unknown>) {
  if (isBusy.value) return;
  isBusy.value = true;
  try {
    await action();
    await refresh();
  } catch (e) {
    toast.add({ title: "That didn't work", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
const put = (body: Record<string, unknown>) => change(() => $fetch(`/api/courses/${id}`, { method: "PUT", body }));
const join = () => change(() => $fetch(`/api/courses/${id}/enrol`, { method: "POST" }));
async function remove() {
  if (!(await confirm.open({ name: course.value!.title, description: "What is in it and the work of students go too. This can't be undone." }).result)) return;
  await change(async () => {
    await $fetch(`/api/courses/${id}`, { method: "DELETE" });
    await navigateTo("/");
  });
}
const tabs = computed(() => [{ label: "Contents", slot: "contents" as const, icon: "i-lucide-list-tree" }, ...((course.value?.isTaught && course.value.hasCohorts) || taught.value.length ? [{ label: "Cohorts", slot: "cohorts" as const, icon: "i-lucide-school" }] : []), { label: "Students", slot: "students" as const, icon: "i-lucide-users" }, { label: "Insights", slot: "insights" as const, icon: "i-lucide-chart-column" }]);
</script>

<template>
  <div v-if="course" class="space-y-8">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl space-y-2">
        <h1 class="flex items-center gap-3 text-2xl font-semibold text-highlighted">{{ course.title }} <UBadge v-if="!course.isPublished" label="Draft" color="neutral" variant="subtle" /></h1>
        <p v-if="course.organisation" class="flex items-center gap-1.5 text-sm text-muted"><UIcon name="i-lucide-building-2" class="size-4" />{{ course.organisation }}</p>
        <p v-if="course.description" class="whitespace-pre-line text-muted">{{ course.description }}</p>
      </div>
      <div v-if="course.isTaught" class="flex items-center gap-2">
        <CourseInvite :course="course" @changed="refresh()" />
        <UButton :label="course.isPublished ? 'Unpublish' : 'Publish'" :color="course.isPublished ? 'neutral' : 'primary'" :variant="course.isPublished ? 'outline' : 'solid'" :disabled="isBusy || (!course.isPublished && !steps.length)" @click="put({ isPublished: !course.isPublished })" />
        <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" aria-label="Edit title and description" @click="isEditing = true" />
        <UButton icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete course" @click="remove" />
      </div>
      <UButton v-if="!course.isEnrolled && course.canJoin && !isStaff" label="Join course" size="lg" :loading="isBusy" @click="join" />
      <UButton v-else-if="course.isEnrolled && next && canOpen" :to="`/steps/${next.id}`" :label="doneCount === steps.length ? 'Look again' : doneCount || next.state === 'started' ? 'Continue' : 'Start'" trailing-icon="i-lucide-arrow-right" size="lg" />
    </div>
    <CourseForm v-if="course.isTaught" v-model:open="isEditing" :course="course" @saved="refresh()" />

    <UAlert v-if="state === 'upcoming'" color="info" variant="subtle" :title="`${course.cohort!.name} hasn't started yet`" :description="`Steps open then. ${formatDates(course.cohort!)}.`" />
    <UAlert v-else-if="state === 'ended'" color="neutral" variant="subtle" :title="`${course.cohort!.name} has ended`" description="You can still look at the steps and your work, but not run it." />
    <p v-else-if="state" class="text-muted">{{ [course.cohort!.name, course.stream].filter(Boolean).join(", ") }}, {{ formatDates(course.cohort!) }}</p>

    <div v-if="course.isEnrolled && steps.length" class="space-y-2">
      <p>{{ doneCount }} of {{ formatSteps(steps.length) }} done</p>
      <UProgress :model-value="doneCount" :max="steps.length" aria-label="Your progress" />
    </div>
    <p v-if="runsText" class="text-sm text-muted">{{ runsText }}</p>

    <UTabs v-if="isStaff" :items="tabs" variant="link" color="primary" :ui="{ content: 'pt-4' }">
      <template #contents>
        <CourseTree v-if="course.isTaught" :course-id="id" :tree="tree" @changed="refresh()" />
        <CourseContents v-else :tree="tree" can-open :has-progress="course.isEnrolled" />
      </template>
      <template #cohorts><CourseCohorts :course-id="id" :cohorts="taught" :can-manage="course.isTaught" /></template>
      <template #students>
        <USelect v-if="cohorts.length" v-model="shown" :items="choices" class="mb-4 w-64" aria-label="Whose students to show" />
        <CourseStudents :key="shown" :course-id="id" v-bind="group" :tree="tree" :daily-runs="course.dailyRuns" :can-remove="course.isTaught" />
      </template>
      <template #insights>
        <USelect v-if="cohorts.length" v-model="shown" :items="choices" class="mb-4 w-64" aria-label="Whose students to show" />
        <CourseInsights :key="shown" :course-id="id" v-bind="group" />
      </template>
    </UTabs>
    <CourseContents v-else :tree="tree" :can-open="!!canOpen" :has-progress="course.isEnrolled" />
  </div>
</template>
