<script setup lang="ts">
/** Every public course, also for visitors. */
// @lat: [[courses#Courses#Library]]
usePage("Library");
const { user } = useUser();
const { data: courses, error, status } = useFetch("/api/library", { key: "library", getCachedData: () => undefined });
const { data: beta } = useFetch("/api/beta", { key: "beta" });
const search = ref("");
const found = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  return (courses.value ?? []).filter((course) => words.every((word) => `${course.title} ${course.description}`.toLowerCase().includes(word)));
});
</script>

<template>
  <div class="space-y-8">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1">
        <h1 class="text-2xl font-semibold text-highlighted">Library</h1>
        <p class="text-muted">Courses that anyone can join.</p>
      </div>
      <UButton v-if="!user && beta?.isOpen" to="/beta" label="Join the beta" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" title="Couldn't load the library" :description="errorText(error)" />
    <UInput v-if="courses?.length" v-model="search" type="search" icon="i-lucide-search" placeholder="Search courses" aria-label="Search courses" class="w-full max-w-md" />
    <ul v-if="found.length" class="grid gap-6 sm:grid-cols-2">
      <li v-for="course in found" :key="course.id" class="node-card relative flex flex-col gap-2 p-4 hover:bg-muted">
        <h2><NuxtLink :to="`/library/${course.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ course.title }}</NuxtLink></h2>
        <p v-if="course.description" class="line-clamp-3 text-sm text-muted">{{ course.description }}</p>
        <p class="mt-auto pt-2 text-sm">{{ formatLessons(course.lessonCount) }}, {{ formatSteps(course.stepCount) }}<template v-if="course.includedRuns">, {{ formatRuns(course.includedRuns) }} included</template></p>
      </li>
    </ul>
    <p v-else-if="status === 'success'" class="node-card px-6 py-16 text-center text-muted">{{ courses?.length ? "No course matches that." : "There are no public courses yet." }}</p>
  </div>
</template>
