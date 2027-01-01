<script setup lang="ts">
import { type CohortDates, cohortState } from "#shared/cohorts";

const props = defineProps<{ cohort: CohortDates }>();
const badges = { upcoming: { label: "Upcoming", color: "info" }, running: { label: "Running", color: "success" }, ended: { label: "Ended", color: "neutral" } } as const;
const badge = computed(() => badges[cohortState(props.cohort)]);
</script>

<template>
  <UBadge v-bind="badge" variant="subtle" />
</template>
