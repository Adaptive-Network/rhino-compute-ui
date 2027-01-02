<script setup lang="ts">
/** Where the invite link of a course or a cohort leads, also for visitors. */
const url = `/api/join/${encodeURIComponent(useRoute().params.code as string)}` as string;
type Offer = { id: string; title: string; description: string; includedRuns: number | null; lessonCount: number; stepCount: number; tree: []; cohort: { name: string; startsAt: string | null; endsAt: string | null } | null; isPublished: boolean; hasJoined: boolean };
const { data: course, error } = await useFetch<Offer>(url, { key: url, getCachedData: () => undefined });
if (!course.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: errorText(error.value), fatal: true });
if (course.value.hasJoined) await navigateTo(`/courses/${course.value.id}`, { replace: true });
usePage(() => ({ title: `Join ${course.value!.title}` }));
const join = () => $fetch<{ courseId: string }>(url, { method: "POST" });
</script>

<template>
  <JoinCourse v-if="course" :course="course" :join="join" />
</template>
