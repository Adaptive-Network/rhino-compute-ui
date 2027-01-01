<script setup lang="ts">
import { type CourseItem, lessonsIn, stepsIn } from "#shared/courses";

/** What is in a course, for who takes it or thinks about joining. */
const props = defineProps<{ tree: CourseItem[]; canOpen: boolean; hasProgress: boolean }>();
const numbers = computed(() => new Map(lessonsIn(props.tree).map((lesson, i) => [lesson.id, i + 1])));
/** Chapters, and the lessons between them in groups without a title. */
const groups = computed(() => props.tree.reduce<{ id: string; title?: string; lessons: CourseItem[] }[]>((list, item) => {
  const last = list.at(-1);
  if (item.kind === "chapter") list.push({ id: item.id, title: item.title, lessons: item.items });
  else if (last && !last.title) last.lessons.push(item);
  else list.push({ id: item.id, lessons: [item] });
  return list;
}, []));
const progressOf = (items: CourseItem[]) => {
  const steps = stepsIn(items);
  return `${steps.filter((step) => step.state === "done").length} of ${formatSteps(steps.length)} done`;
};
const icons = { new: "i-lucide-circle", started: "i-lucide-circle-dot", done: "i-lucide-circle-check" };
const states = { new: "Not started", started: "Started", done: "Done" };
</script>

<template>
  <div class="space-y-8">
    <section v-for="group in groups" :key="group.id" class="space-y-3">
      <div v-if="group.title" class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="text-lg font-semibold text-highlighted">{{ group.title }}</h2>
        <span v-if="hasProgress" class="text-sm text-muted">{{ progressOf(group.lessons) }}</span>
      </div>
      <p v-if="!group.lessons.length" class="text-muted">There is nothing in this chapter yet.</p>
      <div v-for="lesson in group.lessons" :key="lesson.id" class="node-card overflow-hidden">
        <h3 class="flex items-baseline gap-2 px-4 py-3 font-semibold text-highlighted"><span class="text-muted tabular-nums">{{ numbers.get(lesson.id) }}</span> {{ lesson.title }}</h3>
        <ol v-if="lesson.items.length" class="divide-y divide-default border-t border-default">
          <li v-for="step in lesson.items" :key="step.id" class="relative flex items-center gap-3 px-4 py-2.5" :class="canOpen && 'hover:bg-muted'">
            <UIcon v-if="hasProgress" :name="icons[step.state ?? 'new']" class="size-5 shrink-0" :class="(step.state ?? 'new') === 'new' ? 'text-dimmed' : 'text-success'" role="img" :aria-label="states[step.state ?? 'new']" />
            <NuxtLink v-if="canOpen" :to="`/steps/${step.id}`" class="min-w-0 flex-1 text-highlighted after:absolute after:inset-0">{{ step.title }}</NuxtLink>
            <span v-else class="min-w-0 flex-1">{{ step.title }}</span>
            <span class="flex items-center gap-1.5 text-sm text-muted"><UIcon :name="step.hasEditor ? 'i-lucide-workflow' : 'i-lucide-book-open'" class="size-4" /> {{ step.hasEditor ? "Exercise" : "Reading" }}</span>
          </li>
        </ol>
      </div>
    </section>
    <p v-if="!groups.length" class="text-muted">There is nothing in this course yet.</p>
  </div>
</template>
