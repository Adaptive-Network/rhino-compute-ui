<script setup lang="ts">
/** The page of a public course, also for visitors. */
const id = useRoute().params.id as string;
const { data: course, error } = await useFetch(`/api/library/${id}`, { key: `library-${id}`, getCachedData: () => undefined });
if (!course.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: errorText(error.value), fatal: true });
if (course.value.hasJoined) await navigateTo(`/courses/${id}`, { replace: true });
usePage(() => ({ title: course.value!.title, parent: { label: "Library", to: "/library" } }));
async function join() {
  await $fetch(`/api/courses/${id}/enrol`, { method: "POST" });
  return { courseId: id };
}
</script>

<template>
  <JoinCourse v-if="course" :course="course" :join="join" />
</template>
