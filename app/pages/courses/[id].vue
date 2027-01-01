<script setup lang="ts">
import { ConfirmDelete } from "#components";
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
const canOpen = computed(() => course.value?.isEnrolled || course.value?.isTaught);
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
const tabs = [{ label: "Contents", slot: "contents" as const, icon: "i-lucide-list-tree" }, { label: "Students", slot: "students" as const, icon: "i-lucide-users" }, { label: "Insights", slot: "insights" as const, icon: "i-lucide-chart-column" }];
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
        <UButton :label="course.isPublished ? 'Unpublish' : 'Publish'" :color="course.isPublished ? 'neutral' : 'primary'" :variant="course.isPublished ? 'outline' : 'solid'" :disabled="isBusy || (!course.isPublished && !steps.length)" @click="put({ isPublished: !course.isPublished })" />
        <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" aria-label="Edit title and description" @click="isEditing = true" />
        <UButton icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete course" @click="remove" />
      </div>
      <UButton v-if="!course.isEnrolled && course.canJoin" label="Join course" size="lg" :loading="isBusy" @click="join" />
      <UButton v-else-if="course.isEnrolled && next" :to="`/steps/${next.id}`" :label="doneCount === steps.length ? 'Look again' : doneCount || next.state === 'started' ? 'Continue' : 'Start'" trailing-icon="i-lucide-arrow-right" size="lg" />
    </div>
    <CourseForm v-if="course.isTaught" v-model:open="isEditing" :course="course" @saved="refresh()" />

    <div v-if="course.isEnrolled && steps.length" class="space-y-2">
      <p>{{ doneCount }} of {{ formatSteps(steps.length) }} done</p>
      <UProgress :model-value="doneCount" :max="steps.length" aria-label="Your progress" />
    </div>

    <UTabs v-if="course.isTaught" :items="tabs" variant="link" color="primary" :ui="{ content: 'pt-4' }">
      <template #contents><CourseTree :course-id="id" :tree="tree" @changed="refresh()" /></template>
      <template #students><CourseStudents :course-id="id" :tree="tree" :daily-runs="course.dailyRuns" /></template>
      <template #insights><CourseInsights :course-id="id" /></template>
    </UTabs>
    <CourseContents v-else :tree="tree" :can-open="!!canOpen" :has-progress="course.isEnrolled" />
  </div>
</template>
