<script setup lang="ts">
import { QUIET_DAYS } from "#shared/courses";

/** How a course does, for its instructor. */
const props = defineProps<{ courseId: string; cohortId?: string; streamId?: string }>();
const { data, error } = useFetch(`/api/courses/${props.courseId}/insights`, { query: { cohortId: props.cohortId, streamId: props.streamId }, key: `insights-${props.courseId}-${props.streamId ?? props.cohortId ?? "all"}`, getCachedData: () => undefined });
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const tiles = computed(() => {
  const it = data.value;
  return [
    [
      { label: "Enrolled", value: it && `${it.students}` },
      { label: "Finished the course", value: it && (it.students ? `${it.finished} (${percent(it.finished, it.students)})` : "–") },
      { label: `Active in the last ${QUIET_DAYS} days`, value: it && `${it.active}` },
    ],
    [
      { label: "Average time per lesson", value: it && formatDuration(it.averageLessonSeconds) },
      { label: "Total compute time", value: it && formatDuration(it.computeMs / 1000) },
      { label: "Total compute cost", value: it && (it.source === "local" && !(it.spend.vercelUsd + it.spend.rhinoUsd) ? "–" : formatUsd(it.spend.vercelUsd + it.spend.rhinoUsd)) },
      { label: "Runs, of which failed", value: it && (it.runs ? `${it.runs}, ${percent(it.failedRuns, it.runs)}` : "0") },
    ],
  ];
});
/** Where most students stopped. None while nobody did. */
const most = computed(() => Math.max(1, ...(data.value?.lessons.flatMap((lesson) => lesson.steps.map((step) => step.stopped)) ?? [])));
const rows = computed(() => data.value?.lessons.flatMap((lesson, i) => [{ ...lesson, number: `${i + 1}`, isLesson: true }, ...lesson.steps.map((step, k) => ({ ...step, number: `${i + 1}.${k + 1}`, isLesson: false }))]));
</script>

<template>
  <section class="space-y-4">
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <template v-else>
      <StatTiles v-for="(group, i) in tiles" :key="i" :tiles="group" />
      <p class="text-sm text-muted">
        Compute is what students ran in this course, without your own tries. Costs are estimates from list prices.
        <template v-if="data?.source === 'local'"> Runs on your own Compute have no cost.</template>
        <template v-if="data?.includedUsd"> {{ formatUsd(data.includedUsd) }} is for runs that come with the course, which its instructor pays.</template>
        Time counts while a student is at work on a step, until they mark it as done.
      </p>
      <div v-if="rows?.length" class="node-card overflow-x-auto">
        <table class="w-full text-left text-sm">
          <caption class="sr-only">Lessons and steps</caption>
          <thead class="border-b border-default text-muted">
            <tr class="[&>th]:px-4 [&>th]:py-2 [&>th]:font-medium">
              <th>Lesson or step</th><th class="text-right">Started</th><th class="text-right">Done</th><th class="text-right">Average time</th><th class="text-right">Runs</th><th class="text-right">Failed</th>
              <th class="text-right"><UTooltip :text="`Students who did nothing for ${QUIET_DAYS} days, and would go on here`"><span tabindex="0" class="underline decoration-dotted underline-offset-4">Stopped here</span></UTooltip></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-default tabular-nums">
            <tr v-for="row in rows" :key="row.id" class="[&>*]:px-4 [&>*]:py-2" :class="row.isLesson && 'bg-muted font-medium'">
              <th scope="row" class="min-w-48 [font-weight:inherit] text-highlighted" :class="!row.isLesson && 'pl-10!'"><span class="mr-2 text-muted">{{ row.number }}</span>{{ row.title }}</th>
              <td class="text-right">{{ row.started }}</td>
              <td class="text-right">{{ row.done }}</td>
              <td class="whitespace-nowrap text-right">{{ formatDuration(row.averageSeconds) }}</td>
              <td class="text-right">{{ row.runs || "–" }}</td>
              <td class="text-right">{{ row.runs ? percent(row.failedRuns, row.runs) : "–" }}</td>
              <td class="text-right"><UBadge v-if="!row.isLesson && row.stopped === most" :label="`${row.stopped}`" color="warning" variant="subtle" /><template v-else>{{ row.stopped || "–" }}</template></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
