<script setup lang="ts">
import type { StepState } from "#shared/courses";

type Step = {
  id: string; courseId: string; lessonId: string; lesson: string; chapter: string | null; title: string; course: string; content: string; hasEditor: boolean; needsRun: boolean; hasRun: boolean;
  isTaught: boolean; isEnrolled: boolean; state: StepState; steps: { id: string; title: string; lessonId: string }[];
};
/** What a step says, and what a student does when they are through: on its own page, or beside the editor. */
const props = defineProps<{ step: Step; canStartOver?: boolean }>();
const emit = defineEmits<{ changed: []; startOver: [] }>();
const toast = useToast();

const index = computed(() => props.step.steps.findIndex((item) => item.id === props.step.id));
const previous = computed(() => props.step.steps[index.value - 1]);
const next = computed(() => props.step.steps[index.value + 1]);
/** Its place in its lesson. */
const siblings = computed(() => props.step.steps.filter((item) => item.lessonId === props.step.lessonId));
const isDone = computed(() => props.step.state === "done");
const mustRun = computed(() => props.step.needsRun && !props.step.hasRun && !isDone.value);

const isBusy = ref(false);
async function mark(done: boolean) {
  isBusy.value = true;
  try {
    await $fetch(`/api/steps/${props.step.id}/progress`, { method: "PUT", body: { isDone: done } });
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
      <p class="text-sm text-muted"><template v-if="step.chapter">{{ step.chapter }}, </template>{{ step.lesson }}</p>
      <p class="text-sm text-muted">Step {{ siblings.findIndex((item) => item.id === step.id) + 1 }} of {{ siblings.length }}</p>
      <h1 class="text-2xl font-semibold text-highlighted">{{ step.title }}</h1>
    </header>
    <UEditor v-if="step.content" :key="step.content" :model-value="step.content" content-type="markdown" :editable="false" :starter-kit="{ link: { openOnClick: true } }" :ui="{ base: 'p-0 sm:px-0' }" />
    <p v-else class="text-muted">This step has no text yet.</p>

    <footer class="space-y-4 border-t border-default pt-4">
      <template v-if="step.isEnrolled">
        <div v-if="isDone" class="flex items-center justify-between gap-2">
          <span class="flex items-center gap-2 font-medium text-success"><UIcon name="i-lucide-circle-check" class="size-5" /> Done</span>
          <UButton label="Not done after all" size="sm" color="neutral" variant="ghost" :loading="isBusy" @click="mark(false)" />
        </div>
        <template v-else>
          <UButton label="Mark as done" icon="i-lucide-check" :disabled="mustRun" :loading="isBusy" @click="mark(true)" />
          <p v-if="mustRun" class="text-sm text-muted">Run your definition successfully to finish this step.</p>
        </template>
      </template>
      <div class="flex flex-wrap gap-2">
        <UButton v-if="previous" :to="`/steps/${previous.id}`" label="Previous" icon="i-lucide-arrow-left" size="sm" color="neutral" variant="outline" />
        <UButton v-if="next" :to="`/steps/${next.id}`" :label="next.lessonId === step.lessonId ? 'Next step' : 'Next lesson'" trailing-icon="i-lucide-arrow-right" size="sm" color="neutral" variant="outline" />
        <UButton v-if="canStartOver" label="Start over" icon="i-lucide-rotate-ccw" size="sm" color="neutral" variant="ghost" @click="emit('startOver')" />
        <UButton v-if="step.isTaught" :to="`/steps/${step.id}/edit`" label="Edit step" icon="i-lucide-pencil" size="sm" color="neutral" variant="ghost" />
      </div>
    </footer>
  </article>
</template>
