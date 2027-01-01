<script setup lang="ts">
/** How far each student is, with a link to what they made. */
const props = defineProps<{ courseId: string; lessons: { id: string; title: string }[] }>();
const { data: students, error } = useFetch(`/api/courses/${props.courseId}/students`, { key: `students-${props.courseId}`, getCachedData: () => undefined });
const rows = computed(() => students.value?.map((student) => {
  const steps = props.lessons.map((lesson) => {
    const step = student.lessons.find((item) => item.id === lesson.id);
    return { ...lesson, state: step?.state ?? ("new" as const), definitionId: step?.definitionId ?? null };
  });
  return { ...student, steps, doneCount: steps.filter((step) => step.state === "done").length };
}));
const icons = { new: "i-lucide-circle", started: "i-lucide-circle-dot", done: "i-lucide-circle-check" };
const states = { new: "not started", started: "started", done: "done" };
</script>

<template>
  <section class="space-y-4">
    <h2 class="text-lg font-semibold text-highlighted">Students</h2>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <div v-else-if="rows?.length" class="node-card overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="border-b border-default text-muted">
          <tr>
            <th class="px-4 py-2 font-medium">Student</th>
            <th class="px-4 py-2 font-medium">Done</th>
            <th v-for="(lesson, i) in lessons" :key="lesson.id" class="px-1 py-2 text-center font-medium"><UTooltip :text="lesson.title"><span>{{ i + 1 }}</span></UTooltip></th>
            <th class="px-4 py-2 font-medium">Last active</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default">
          <tr v-for="row in rows" :key="row.id">
            <td class="px-4 py-2 font-medium text-highlighted">{{ row.email ?? "Unknown" }}</td>
            <td class="px-4 py-2 tabular-nums">{{ row.doneCount }} of {{ lessons.length }}</td>
            <td v-for="step in row.steps" :key="step.id" class="px-1 py-2 text-center">
              <UTooltip :text="`${step.title}: ${states[step.state]}${step.definitionId ? '. Open their work' : ''}`">
                <UButton v-if="step.definitionId" :to="`/definitions/${step.definitionId}`" :icon="icons[step.state]" size="sm" color="success" variant="ghost" :aria-label="`Open the work of ${row.email} on ${step.title}, ${states[step.state]}`" />
                <span v-else class="inline-flex p-1.5" role="img" :aria-label="`${step.title}: ${states[step.state]}`"><UIcon :name="icons[step.state]" class="size-4" :class="step.state === 'new' ? 'text-dimmed' : 'text-success'" /></span>
              </UTooltip>
            </td>
            <td class="whitespace-nowrap px-4 py-2 text-muted">{{ formatAgo(row.lastActiveAt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="rows" class="text-muted">Nobody has joined yet.</p>
  </section>
</template>
