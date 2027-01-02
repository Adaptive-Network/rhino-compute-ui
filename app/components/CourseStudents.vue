<script setup lang="ts">
import { ConfirmDelete } from "#components";
import { type CourseItem, isQuiet, lessonsIn } from "#shared/courses";

/** How far each student is, what they used, and links to what they made. */
const props = defineProps<{ courseId: string; tree: CourseItem[]; dailyRuns: number; canRemove?: boolean; cohortId?: string; streamId?: string }>();
const { data: students, error, refresh } = useFetch(`/api/courses/${props.courseId}/students`, { query: { cohortId: props.cohortId, streamId: props.streamId }, key: `students-${props.courseId}-${props.streamId ?? props.cohortId ?? "all"}`, getCachedData: () => undefined });
// Who is working now changes while an instructor looks.
const timer = setInterval(() => document.hidden || refresh(), 20_000);
onScopeDispose(() => clearInterval(timer));
const lessons = computed(() => lessonsIn(props.tree));
const stepCount = computed(() => lessons.value.reduce((sum, lesson) => sum + lesson.items.length, 0));

const sorts = { name: "Name", progress: "Progress", cost: "Cost", compute: "Compute time", active: "Last active" };
const sort = ref<keyof typeof sorts>("name");
const rows = computed(() => students.value?.map((student) => {
  const marks = lessons.value.map((lesson) => ({
    ...lesson,
    items: lesson.items.map((step) => {
      const mark = student.steps.find((item) => item.id === step.id);
      return { ...step, state: mark?.state ?? ("new" as const), definitionId: mark?.definitionId ?? null, isOpen: student.openSteps.includes(step.id) };
    }),
  }));
  const doneCount = marks.flatMap((lesson) => lesson.items).filter((step) => step.state === "done").length;
  return { ...student, marks, doneCount, cost: student.use.vercelUsd + student.use.rhinoUsd, isQuiet: doneCount < stepCount.value && isQuiet(student.lastActiveAt) };
}).sort((a, b) => ({
  name: 0,
  progress: b.doneCount - a.doneCount,
  cost: b.cost - a.cost,
  compute: b.use.computeMs - a.use.computeMs,
  active: +new Date(b.lastActiveAt) - +new Date(a.lastActiveAt),
})[sort.value]));
/** Without what is the same for everyone shown. */
const detailsOf = (row: { name: string | null; email: string | null; cohort: string | null; stream: string | null }) =>
  [row.name && row.email, !props.cohortId && !props.streamId && row.cohort, !props.streamId && row.stream].filter(Boolean).join(", ");
/** Whether anyone here got runs with the course. */
const hasQuota = computed(() => !!rows.value?.some((row) => row.includedRuns !== null));
const open = ref<string | null>(null);
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
async function remove(row: { id: string; name: string | null; email: string | null }) {
  if (!(await confirm.open({ name: row.name || (row.email ?? "this student"), action: "Remove", description: "They lose the course. Their work and progress come back if they join again. Make a new link if they shouldn't." }).result)) return;
  try {
    await $fetch(`/api/courses/${props.courseId}/students`, { method: "DELETE", body: { userId: row.id } });
  } catch (e) {
    toast.add({ title: "Couldn't remove them", description: errorText(e), color: "error" });
  }
  await refresh();
}
const icons = { new: "i-lucide-circle", started: "i-lucide-circle-dot", done: "i-lucide-circle-check" };
const states = { new: "not started", started: "started", done: "done" };
</script>

<template>
  <section class="space-y-4">
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <template v-else-if="rows?.length">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-muted">Compute and cost are only for this course. Costs are estimates. Each student can start {{ dailyRuns }} runs a day.<template v-if="hasQuota"> Included runs are on the spend of the course's instructor.</template></p>
        <USelect v-model="sort" :items="Object.entries(sorts).map(([value, label]) => ({ value, label: `Sort by ${label.toLowerCase()}` }))" size="sm" class="w-48" aria-label="Sort students" />
      </div>
      <div class="node-card overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-default text-muted">
            <tr class="[&>th]:px-4 [&>th]:py-2 [&>th]:font-medium"><th>Student</th><th>Steps done</th><th class="text-right">Runs today</th><th class="text-right">Runs</th><th v-if="hasQuota" class="text-right">Included</th><th class="text-right">Compute time</th><th class="text-right">Cost</th><th>Last active</th><th><span class="sr-only">Work</span></th></tr>
          </thead>
          <tbody class="divide-y divide-default">
            <template v-for="row in rows" :key="row.id">
              <tr class="tabular-nums [&>td]:px-4 [&>td]:py-2">
                <td><span class="font-medium text-highlighted">{{ row.name || (row.email ?? "Unknown") }}</span><span v-if="detailsOf(row)" class="block text-muted">{{ detailsOf(row) }}</span></td>
                <td class="whitespace-nowrap">{{ row.doneCount }} of {{ stepCount }}</td>
                <td class="whitespace-nowrap text-right"><UBadge v-if="row.use.runsToday >= dailyRuns" :label="`${row.use.runsToday}, at the limit`" color="warning" variant="subtle" /><template v-else>{{ row.use.runsToday }}</template></td>
                <td class="text-right">{{ row.use.runs }}</td>
                <td v-if="hasQuota" class="whitespace-nowrap text-right">{{ row.includedRuns === null ? "–" : `${row.use.includedRuns} of ${row.includedRuns}` }}</td>
                <td class="whitespace-nowrap text-right">{{ row.use.computeMs ? formatDuration(row.use.computeMs / 1000) : "–" }}</td>
                <td class="whitespace-nowrap text-right">{{ row.cost ? formatUsd(row.cost) : "–" }}</td>
                <td class="whitespace-nowrap text-muted"><UBadge v-if="row.openSteps.length" label="Working now" color="success" variant="subtle" size="sm" /><template v-else>{{ formatAgo(row.lastActiveAt) }}</template> <UBadge v-if="row.isQuiet" label="Quiet" color="warning" variant="subtle" size="sm" /></td>
                <td class="text-right"><UButton :icon="open === row.id ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" size="sm" color="neutral" variant="ghost" :aria-label="`Steps of ${row.email}`" :aria-expanded="open === row.id" @click="open = open === row.id ? null : row.id" /></td>
              </tr>
              <tr v-if="open === row.id">
                <td :colspan="hasQuota ? 9 : 8" class="bg-muted px-4 py-3">
                  <dl class="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <div v-for="(lesson, i) in row.marks" :key="lesson.id">
                      <dt class="font-medium">{{ i + 1 }} {{ lesson.title }}</dt>
                      <dd v-for="step in lesson.items" :key="step.id" class="flex items-center gap-2 py-0.5">
                        <UIcon :name="icons[step.state]" class="size-4 shrink-0" :class="step.state === 'new' ? 'text-dimmed' : 'text-success'" role="img" :aria-label="states[step.state]" />
                        <NuxtLink v-if="step.definitionId" :to="`/definitions/${step.definitionId}`" class="underline" :aria-label="`Open the work of ${row.email} on ${step.title}`">{{ step.title }}</NuxtLink>
                        <span v-else>{{ step.title }}</span>
                        <UButton v-if="step.isOpen" :to="`/definitions/${step.definitionId}`" label="Join" icon="i-lucide-users" size="xs" color="success" variant="subtle" :aria-label="`Join ${row.email} on ${step.title}`" />
                      </dd>
                    </div>
                  </dl>
                  <UButton v-if="canRemove && !row.cohort" label="Remove from the course" icon="i-lucide-user-minus" size="sm" color="error" variant="ghost" class="mt-3 -ml-2" @click="remove(row)" />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>
    <p v-else-if="rows" class="text-muted">Nobody has joined yet.</p>
  </section>
</template>
