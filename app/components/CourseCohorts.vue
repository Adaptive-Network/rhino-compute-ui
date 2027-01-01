<script setup lang="ts">
import type { CohortDates } from "#shared/cohorts";

/** The runs of a course, each with its own students. */
defineProps<{ courseId: string; cohorts: (CohortDates & { id: string; name: string; listed: number; joined: number })[]; canManage: boolean }>();
const isCreating = ref(false);
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <p class="max-w-xl text-muted">A cohort is one run of this course, such as a term, with its own dates, class list and instructors.</p>
      <UButton v-if="canManage" label="New cohort" icon="i-lucide-plus" @click="isCreating = true" />
    </div>
    <ul v-if="cohorts.length" class="node-card divide-y divide-default">
      <li v-for="cohort in cohorts" :key="cohort.id" class="relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted">
        <div class="mr-auto min-w-0">
          <h3><NuxtLink :to="`/cohorts/${cohort.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ cohort.name }}</NuxtLink></h3>
          <p class="text-sm text-muted">{{ formatDates(cohort) }}</p>
        </div>
        <span class="text-sm tabular-nums">{{ cohort.joined }} of {{ cohort.listed }} joined</span>
        <CohortStateBadge :cohort="cohort" />
      </li>
    </ul>
    <p v-else class="node-card px-6 py-12 text-center text-muted">There are no cohorts yet.</p>
    <CohortForm v-if="canManage" v-model:open="isCreating" :course-id="courseId" @saved="(id) => navigateTo(`/cohorts/${id}`)" />
  </section>
</template>
