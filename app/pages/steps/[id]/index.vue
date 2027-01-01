<script setup lang="ts">
/** A step to read. One with an editor goes on to the student's own definition, which shows the same text beside it. */
const id = useRoute().params.id as string;
const { definitionId } = await $fetch(`/api/steps/${id}/start`, { method: "POST" }).catch((e) => {
  throw createError({ statusCode: e.status ?? 500, statusMessage: errorText(e), fatal: true });
});
if (definitionId) await navigateTo(`/definitions/${definitionId}`, { replace: true });
const { data: step, error, refresh } = await useFetch(`/api/steps/${id}`, { key: `step-${id}`, getCachedData: () => undefined });
if (!step.value) throw createError({ statusCode: error.value?.status ?? 500, statusMessage: errorText(error.value), fatal: true });
if (step.value.isEnrolled && !definitionId) useActiveTime(id);
usePage(() => ({ title: step.value!.title, parent: { label: step.value!.course, to: `/courses/${step.value!.courseId}` }, courseId: step.value!.courseId }));
</script>

<template>
  <div v-if="step && !definitionId" class="space-y-6">
    <UButton :to="`/courses/${step.courseId}`" :label="step.course" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
    <div class="node-card p-6 sm:p-10"><StepText :step="step" class="mx-auto max-w-2xl" @changed="refresh()" /></div>
  </div>
</template>
