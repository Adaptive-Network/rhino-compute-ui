<script setup lang="ts">
import { ConfirmDelete } from "#components";
import { nextLesson } from "#shared/courses";

const id = useRoute().params.id as string;
const toast = useToast();
const { can } = useUser();
const confirm = useOverlay().create(ConfirmDelete);
const { data: course, error, refresh } = await useFetch(`/api/courses/${id}`, { key: `course-${id}`, getCachedData: () => undefined });
if (!course.value) throw createError({ statusCode: error.value?.status ?? 500, statusMessage: errorText(error.value), fatal: true });
useHead({ title: () => course.value?.title });

const lessons = computed(() => course.value?.lessons ?? []);
const doneCount = computed(() => lessons.value.filter((lesson) => lesson.state === "done").length);
const next = computed(() => nextLesson(lessons.value));
const canOpen = computed(() => course.value?.isEnrolled || course.value?.isTaught);
const isEditing = ref(false);
const isBusy = ref(false);
const newTitle = ref("");

/** One change at a time, and then what the server made of it. */
async function change(action: () => Promise<unknown>) {
  if (isBusy.value) return;
  isBusy.value = true;
  try {
    await action();
    await refresh();
  } catch (e) {
    toast.add({ title: "That didn't work", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
const put = (body: Record<string, unknown>) => change(() => $fetch(`/api/courses/${id}`, { method: "PUT", body }));
const join = () => change(() => $fetch(`/api/courses/${id}/enrol`, { method: "POST" }));
function move(from: number, to: number) {
  const ids = lessons.value.map((lesson) => lesson.id);
  ids.splice(to, 0, ...ids.splice(from, 1));
  return put({ lessonIds: ids });
}
const addLesson = () => newTitle.value.trim() && change(async () => {
  const lesson = await $fetch<{ id: string }>(`/api/courses/${id}/lessons` as string, { method: "POST", body: { title: newTitle.value } });
  await navigateTo(`/lessons/${lesson.id}/edit`);
});
async function remove() {
  if (!(await confirm.open({ name: course.value!.title, description: "Its lessons and the work of students go too. This can't be undone." }).result)) return;
  await change(async () => {
    await $fetch(`/api/courses/${id}`, { method: "DELETE" });
    await navigateTo("/");
  });
}
const icons = { new: "i-lucide-circle", started: "i-lucide-circle-dot", done: "i-lucide-circle-check" };
const states = { new: "Not started", started: "Started", done: "Done" };
</script>

<template>
  <div v-if="course" class="space-y-8">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="max-w-2xl space-y-2">
        <h1 class="flex items-center gap-3 text-2xl font-semibold text-highlighted">{{ course.title }} <UBadge v-if="!course.isPublished" label="Draft" color="neutral" variant="subtle" /></h1>
        <p v-if="course.description" class="whitespace-pre-line text-muted">{{ course.description }}</p>
      </div>
      <div v-if="course.isTaught" class="flex items-center gap-2">
        <UButton :label="course.isPublished ? 'Unpublish' : 'Publish'" :color="course.isPublished ? 'neutral' : 'primary'" :variant="course.isPublished ? 'outline' : 'solid'" :disabled="isBusy || (!course.isPublished && !lessons.length)" @click="put({ isPublished: !course.isPublished })" />
        <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" aria-label="Edit title and description" @click="isEditing = true" />
        <UButton icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete course" @click="remove" />
      </div>
      <UButton v-if="!course.isEnrolled && can.learn.value && course.isPublished" label="Join course" size="lg" :loading="isBusy" @click="join" />
      <UButton v-else-if="course.isEnrolled && next" :to="`/lessons/${next.id}`" :label="doneCount === lessons.length ? 'Look again' : doneCount || next.state === 'started' ? 'Continue' : 'Start'" trailing-icon="i-lucide-arrow-right" size="lg" />
    </div>
    <CourseForm v-if="course.isTaught" v-model:open="isEditing" :course="course" @saved="refresh()" />

    <div v-if="course.isEnrolled && lessons.length" class="space-y-2">
      <p>{{ doneCount }} of {{ formatLessons(lessons.length) }} done</p>
      <UProgress :model-value="doneCount" :max="lessons.length" aria-label="Your progress" />
    </div>

    <section class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Lessons</h2>
      <ol v-if="lessons.length" class="node-card divide-y divide-default overflow-hidden">
        <li v-for="(lesson, i) in lessons" :key="lesson.id" class="relative flex items-center gap-3 px-4 py-3" :class="canOpen && 'hover:bg-muted'">
          <UIcon v-if="course.isEnrolled" :name="icons[lesson.state]" class="size-5 shrink-0" :class="lesson.state === 'new' ? 'text-dimmed' : 'text-success'" role="img" :aria-label="states[lesson.state]" />
          <span class="w-5 shrink-0 text-muted tabular-nums">{{ i + 1 }}</span>
          <NuxtLink v-if="canOpen" :to="course.isTaught ? `/lessons/${lesson.id}/edit` : `/lessons/${lesson.id}`" class="min-w-0 flex-1 font-semibold text-highlighted after:absolute after:inset-0">{{ lesson.title }}</NuxtLink>
          <span v-else class="min-w-0 flex-1 font-semibold">{{ lesson.title }}</span>
          <span class="flex items-center gap-1.5 text-sm text-muted"><UIcon :name="lesson.hasEditor ? 'i-lucide-workflow' : 'i-lucide-book-open'" class="size-4" /> {{ lesson.hasEditor ? "Exercise" : "Reading" }}</span>
          <div v-if="course.isTaught" class="relative flex">
            <UButton icon="i-lucide-arrow-up" size="sm" color="neutral" variant="ghost" :disabled="isBusy || !i" :aria-label="`Move ${lesson.title} up`" @click="move(i, i - 1)" />
            <UButton icon="i-lucide-arrow-down" size="sm" color="neutral" variant="ghost" :disabled="isBusy || i === lessons.length - 1" :aria-label="`Move ${lesson.title} down`" @click="move(i, i + 1)" />
          </div>
        </li>
      </ol>
      <p v-else-if="!course.isTaught" class="text-muted">This course has no lessons yet.</p>
      <form v-if="course.isTaught" class="flex gap-2" @submit.prevent="addLesson">
        <UInput v-model="newTitle" placeholder="Title of a new lesson" aria-label="Title of a new lesson" class="w-full max-w-sm" maxlength="200" />
        <UButton type="submit" label="Add lesson" icon="i-lucide-plus" color="neutral" variant="outline" :disabled="!newTitle.trim() || isBusy" />
      </form>
    </section>

    <CourseStudents v-if="course.isTaught" :course-id="id" :lessons="lessons" />
  </div>
</template>
