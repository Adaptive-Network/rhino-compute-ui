<script setup lang="ts">
import { cohortState } from "#shared/cohorts";

/** Where a cohort's join link leads, after signing in. */
const url = `/api/join/${encodeURIComponent(useRoute().params.code as string)}` as string;
type Offer = { name: string; course: string; courseId: string; description: string; startsAt: string | null; endsAt: string | null; hasJoined: boolean };
const { data: cohort, error } = await useFetch<Offer>(url, { key: url, getCachedData: () => undefined });
if (!cohort.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: errorText(error.value), fatal: true });
if (cohort.value.hasJoined) await navigateTo(`/courses/${cohort.value.courseId}`, { replace: true });
usePage(() => ({ title: `Join ${cohort.value!.course}` }));
const hasEnded = computed(() => cohortState(cohort.value!) === "ended");

const message = ref("");
const isBusy = ref(false);
async function join() {
  isBusy.value = true;
  message.value = "";
  try {
    const { courseId } = await $fetch<{ courseId: string }>(url, { method: "POST" });
    await refreshNuxtData(["courses", "runs-today"]);
    await navigateTo(`/courses/${courseId}`, { replace: true });
  } catch (e) {
    message.value = errorText(e);
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <div v-if="cohort" class="node-card mx-auto max-w-lg space-y-6 p-6 sm:p-8">
    <div class="space-y-2">
      <h1 class="text-2xl font-semibold text-highlighted">{{ cohort.course }}</h1>
      <p class="text-muted">{{ cohort.name }}, {{ formatDates(cohort) }}</p>
      <p v-if="cohort.description" class="whitespace-pre-line">{{ cohort.description }}</p>
    </div>
    <p v-if="hasEnded">This cohort has ended. Ask your instructor for a new link.</p>
    <template v-else>
      <p class="text-sm text-muted">Its instructors will see your address, your progress and work in this course, and what your runs in it cost.</p>
      <p v-if="message" class="text-sm text-error" role="alert">{{ message }}</p>
      <UButton label="Join course" size="lg" :loading="isBusy" @click="join" />
    </template>
  </div>
</template>
