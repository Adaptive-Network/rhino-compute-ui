<script setup lang="ts">
/** The strip under every page: where you are, and how much of today's runs you have used. */
const route = useRoute();
const page = useCurrentPage();
const { data: today, refresh } = useRunsToday();

// Opening another page is a good moment to look again, and a new day gives new runs.
watch(() => route.path, () => refresh());
watch(() => today.value?.resetsAt, (resetsAt, _, onCleanup) => {
  if (!resetsAt) return;
  const timer = setTimeout(() => refresh(), new Date(resetsAt).getTime() - Date.now() + 1000);
  onCleanup(() => clearTimeout(timer));
}, { immediate: true });

const courses = computed(() => today.value?.courses ?? []);
/** The course on the page. Elsewhere the one that is closest to its limit, because that is the one to know about. */
const course = computed(() => courses.value.find((item) => item.id === page.value.courseId)
  ?? [...courses.value].sort((a, b) => b.used / b.limit - a.used / a.limit)[0]);
const isNear = computed(() => !!course.value && course.value.used >= course.value.limit * 0.8);
const isOut = computed(() => !!course.value && course.value.used >= course.value.limit);
const resetTime = computed(() => today.value && new Date(today.value.resetsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
</script>

<template>
  <footer class="sticky bottom-0 z-10 flex min-h-(--footer) shrink-0 items-center gap-2 border-t-2 border-(--outline) bg-default px-2 pb-[env(safe-area-inset-bottom)] text-sm">
    <UDashboardSidebarToggle size="sm" color="neutral" variant="ghost" />
    <p class="flex min-w-0 items-center gap-1.5 px-1" aria-label="Active page">
      <template v-if="page.parent">
        <NuxtLink :to="page.parent.to" class="truncate text-muted hover:underline max-sm:hidden">{{ page.parent.label }}</NuxtLink>
        <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-dimmed max-sm:hidden" />
      </template>
      <span class="truncate font-medium text-highlighted">{{ page.title }}</span>
    </p>
    <div class="ml-auto shrink-0">
      <RingStat v-if="course" :value="course.used" :max="course.limit" label="Runs today" :text="`${course.used}/${course.limit}`" size="sm" :color="isOut ? 'error' : isNear ? 'warning' : 'info'">
        <p>{{ course.title }}. {{ isOut ? "You can run again" : "You get new ones" }} at {{ resetTime }}.</p>
        <p v-if="course.included !== null">{{ course.includedUsed < course.included ? `${course.included - course.includedUsed} of ${course.included} included runs left in this course.` : "You have used the runs that came with this course, so you pay for these." }}</p>
        <ul v-if="courses.length > 1" class="space-y-1 border-t border-default pt-2">
          <li v-for="item in courses" :key="item.id" class="flex justify-between gap-4">
            <NuxtLink :to="`/courses/${item.id}`" class="truncate hover:underline">{{ item.title }}</NuxtLink><span class="shrink-0 tabular-nums">{{ item.used }} of {{ item.limit }}</span>
          </li>
        </ul>
      </RingStat>
      <!-- Without a course there is no limit, so there is nothing for a ring to fill. -->
      <UButton v-else-if="today" to="/runs" size="sm" color="neutral" variant="ghost" icon="i-lucide-activity" :label="`${today.total} ${today.total === 1 ? 'run' : 'runs'} today`" />
    </div>
  </footer>
</template>
