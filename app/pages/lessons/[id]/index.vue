<script setup lang="ts">
/** A lesson to read. One with an editor goes on to the student's own definition, which shows the same text beside it. */
const id = useRoute().params.id as string;
const { definitionId } = await $fetch(`/api/lessons/${id}/start`, { method: "POST" }).catch((e) => {
  throw createError({ statusCode: e.status ?? 500, statusMessage: errorText(e), fatal: true });
});
if (definitionId) await navigateTo(`/definitions/${definitionId}`, { replace: true });
const { data: lesson, error, refresh } = await useFetch(`/api/lessons/${id}`, { key: `lesson-${id}`, getCachedData: () => undefined });
if (!lesson.value) throw createError({ statusCode: error.value?.status ?? 500, statusMessage: errorText(error.value), fatal: true });
const { themeOf } = useUser();
usePageTheme(() => lesson.value && themeOf(lesson.value.theme));
useHead({ title: () => lesson.value?.title });
</script>

<template>
  <div v-if="lesson && !definitionId" class="space-y-6">
    <UButton :to="`/courses/${lesson.courseId}`" :label="lesson.course" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
    <div class="node-card p-6 sm:p-10"><LessonText :lesson="lesson" class="mx-auto max-w-2xl" @changed="refresh()" /></div>
  </div>
</template>
