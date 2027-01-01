<script setup lang="ts">
import type { LessonState } from "#shared/courses";

type Lesson = {
  id: string; courseId: string; title: string; course: string; content: string; hasEditor: boolean; needsRun: boolean; hasRun: boolean;
  isTaught: boolean; isEnrolled: boolean; state: LessonState; lessons: { id: string; title: string }[];
};
/** What a lesson says, and what a student does when they are through: on its own page, or beside the editor. */
const props = defineProps<{ lesson: Lesson; canStartOver?: boolean }>();
const emit = defineEmits<{ changed: []; startOver: [] }>();
const toast = useToast();

const index = computed(() => props.lesson.lessons.findIndex((item) => item.id === props.lesson.id));
const previous = computed(() => props.lesson.lessons[index.value - 1]);
const next = computed(() => props.lesson.lessons[index.value + 1]);
const isDone = computed(() => props.lesson.state === "done");
const mustRun = computed(() => props.lesson.needsRun && !props.lesson.hasRun && !isDone.value);

const isBusy = ref(false);
async function mark(done: boolean) {
  isBusy.value = true;
  try {
    await $fetch(`/api/lessons/${props.lesson.id}/progress`, { method: "PUT", body: { isDone: done } });
    emit("changed");
  } catch (e) {
    toast.add({ title: "Couldn't save your progress", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <article class="space-y-6">
    <header class="space-y-1">
      <p class="text-sm text-muted">Lesson {{ index + 1 }} of {{ lesson.lessons.length }}</p>
      <h1 class="text-2xl font-semibold text-highlighted">{{ lesson.title }}</h1>
    </header>
    <UEditor v-if="lesson.content" :key="lesson.content" :model-value="lesson.content" content-type="markdown" :editable="false" :starter-kit="{ link: { openOnClick: true } }" :ui="{ base: 'p-0 sm:px-0' }" />
    <p v-else class="text-muted">This lesson has no text yet.</p>

    <footer class="space-y-4 border-t border-default pt-4">
      <template v-if="lesson.isEnrolled">
        <div v-if="isDone" class="flex items-center justify-between gap-2">
          <span class="flex items-center gap-2 font-medium text-success"><UIcon name="i-lucide-circle-check" class="size-5" /> Done</span>
          <UButton label="Not done after all" size="sm" color="neutral" variant="ghost" :loading="isBusy" @click="mark(false)" />
        </div>
        <template v-else>
          <UButton label="Mark as done" icon="i-lucide-check" :disabled="mustRun" :loading="isBusy" @click="mark(true)" />
          <p v-if="mustRun" class="text-sm text-muted">Run your definition successfully to finish this lesson.</p>
        </template>
      </template>
      <div class="flex flex-wrap gap-2">
        <UButton v-if="previous" :to="`/lessons/${previous.id}`" label="Previous" icon="i-lucide-arrow-left" size="sm" color="neutral" variant="outline" />
        <UButton v-if="next" :to="`/lessons/${next.id}`" label="Next lesson" trailing-icon="i-lucide-arrow-right" size="sm" color="neutral" variant="outline" />
        <UButton v-if="canStartOver" label="Start over" icon="i-lucide-rotate-ccw" size="sm" color="neutral" variant="ghost" @click="emit('startOver')" />
        <UButton v-if="lesson.isTaught" :to="`/lessons/${lesson.id}/edit`" label="Edit lesson" icon="i-lucide-pencil" size="sm" color="neutral" variant="ghost" />
      </div>
    </footer>
  </article>
</template>
