<script setup lang="ts">
import { type CohortDates, cohortState } from "#shared/cohorts";
import type { CourseItem } from "#shared/courses";

/** A course for who isn't in it yet, with what is in it. New people register here and are in the course at once. */
// @lat: [[courses#Courses#Registering]]
const props = defineProps<{
  course: { title: string; description: string; includedRuns: number | null; lessonCount: number; stepCount: number; tree: CourseItem[]; cohort?: ({ name: string } & CohortDates) | null; isPublished?: boolean };
  /** Joins it, and says which course it was. */
  join: () => Promise<{ courseId: string }>;
}>();
const { user } = useUser();
const message = ref("");
const isBusy = ref(false);
const closed = computed(() =>
  props.course.isPublished === false ? "This course isn't open yet. Ask your instructor when it starts."
  : props.course.cohort && cohortState(props.course.cohort) === "ended" ? "This cohort has ended. Ask your instructor for a new link." : "");

async function enter() {
  if (isBusy.value) return;
  isBusy.value = true;
  message.value = "";
  try {
    const { courseId } = await props.join();
    clearNuxtData(["courses", "runs-today"]);
    await navigateTo(`/courses/${courseId}`, { replace: true });
  } catch (e) {
    message.value = errorText(e);
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
    <div class="space-y-2">
      <h1 class="text-3xl font-semibold text-highlighted">{{ course.title }}</h1>
      <p v-if="course.cohort" class="text-muted">{{ course.cohort.name }}, {{ formatDates(course.cohort) }}</p>
      <p class="text-muted">{{ formatLessons(course.lessonCount) }}, {{ formatSteps(course.stepCount) }}</p>
      <p v-if="course.description" class="whitespace-pre-line pt-2">{{ course.description }}</p>
    </div>
    <div class="node-card space-y-4 p-6 lg:sticky lg:top-8 lg:row-span-2">
      <p v-if="closed">{{ closed }}</p>
      <template v-else>
        <SignInForm v-if="!user" heading="h2" title="Join this course" label="Join course" :on-done="enter" />
        <template v-else>
          <h2 class="text-xl font-semibold text-highlighted">Join this course</h2>
          <UButton label="Join course" size="lg" block :loading="isBusy" @click="enter" />
        </template>
        <p v-if="message" class="text-sm text-error" role="alert">{{ message }}</p>
        <p v-if="course.includedRuns" class="text-sm">{{ formatRuns(course.includedRuns) }} included.</p>
        <p class="text-sm text-muted">Its instructors will see your address, your progress and work in this course, and what your runs in it cost.</p>
      </template>
    </div>
    <CourseContents v-if="course.isPublished !== false" :tree="course.tree" :can-open="false" :has-progress="false" />
  </div>
</template>
