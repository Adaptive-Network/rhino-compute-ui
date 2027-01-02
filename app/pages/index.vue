<script setup lang="ts">
usePage("Courses");
const { can } = useUser();
const { places } = useOrganisations();
const canCreate = computed(() => can.teach.value || places.value.length > 0);
const { data: courses, error, status } = useCourses();
/** Loaded by `WaitingCohorts`. */
const { data: waiting } = useNuxtData<unknown[]>("waiting-cohorts");
const isCreating = ref(false);
const sections = computed(() => {
  const list = courses.value ?? [];
  return [
    { title: "Your courses", courses: list.filter((course) => course.isEnrolled) },
    { title: can.manage.value ? "All courses" : "Courses you teach", courses: list.filter((course) => (course.isTaught || course.isAssisted) && !course.isEnrolled) },
    { title: can.learn.value ? "Courses you can join" : "Other courses", courses: list.filter((course) => !course.isPublic && !course.isTaught && !course.isAssisted && !course.isEnrolled) },
  ].filter((section) => section.courses.length);
});
</script>

<template>
  <div class="space-y-8">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold text-highlighted">Courses</h1>
      <div class="flex gap-2">
        <UButton to="/library" label="Find a course" icon="i-lucide-library" color="neutral" variant="outline" />
        <UButton v-if="canCreate" label="New course" icon="i-lucide-plus" @click="isCreating = true" />
      </div>
    </div>
    <CourseForm v-model:open="isCreating" @saved="(id) => navigateTo(`/courses/${id}`)" />
    <UAlert v-if="error" color="error" variant="subtle" title="Couldn't load the courses" :description="errorText(error)" />

    <WaitingCohorts />
    <section v-for="section in sections" :key="section.title" class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">{{ section.title }}</h2>
      <ul class="grid gap-6 sm:grid-cols-2">
        <li v-for="course in section.courses" :key="course.id" class="node-card relative flex flex-col gap-2 p-4 hover:bg-muted">
          <div class="flex items-start justify-between gap-2">
            <h3><NuxtLink :to="`/courses/${course.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ course.title }}</NuxtLink></h3>
            <UBadge v-if="!course.isPublished" label="Draft" color="neutral" variant="subtle" />
          </div>
          <p v-if="course.organisation" class="flex items-center gap-1.5 text-sm text-muted"><UIcon name="i-lucide-building-2" class="size-4" />{{ course.organisation }}</p>
          <p v-if="course.description" class="line-clamp-3 text-sm text-muted">{{ course.description }}</p>
          <div class="mt-auto space-y-2 pt-2 text-sm">
            <p>{{ course.isEnrolled ? `${course.doneCount} of ${formatSteps(course.stepCount)} done` : `${formatLessons(course.lessonCount)}, ${formatSteps(course.stepCount)}` }}</p>
            <UProgress v-if="course.isEnrolled && course.stepCount" :model-value="course.doneCount" :max="course.stepCount" :aria-label="`Progress in ${course.title}`" />
          </div>
        </li>
      </ul>
    </section>
    <p v-if="status === 'success' && !sections.length && !waiting?.length" class="node-card px-6 py-16 text-center text-muted">{{ canCreate ? "Find a course in the library, or make your own and publish it when it's ready." : "Find a course in the library." }}</p>
  </div>
</template>
