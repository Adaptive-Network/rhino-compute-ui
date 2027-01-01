<script setup lang="ts">
import type { ScriptComment, Thread } from "#shared/live";

/** A comment on a student's work with its answers, in the panel and at the nodes that it is about. */
const props = defineProps<{ thread: Thread; live: ReturnType<typeof useLive> }>();
const toast = useToast();
const isAnswering = ref(false);
const all = computed<ScriptComment[]>(() => [props.thread, ...props.thread.replies]);

const isBusy = ref(false);
async function change(work: () => Promise<void>) {
  isBusy.value = true;
  try {
    await work();
  } catch (e) {
    toast.add({ title: "Couldn't change the comment", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
async function answer(text: string) {
  await props.live.comment(text, [], props.thread.id);
  isAnswering.value = false;
}
</script>

<template>
  <div class="space-y-3">
    <div v-for="item in all" :key="item.id" class="text-sm" :class="item.parentId && 'border-l-2 border-default pl-3'">
      <div class="flex items-center gap-2">
        <span class="truncate font-medium text-highlighted">{{ item.isMine ? "You" : live.nameOf(item) }}</span>
        <span class="shrink-0 text-muted">{{ formatAgo(item.createdAt) }}</span>
        <UButton v-if="item.isMine && (item.parentId || !thread.replies.length)" icon="i-lucide-trash-2" size="xs" color="neutral" variant="ghost" class="ml-auto" aria-label="Delete this comment" :disabled="isBusy" @click="change(() => live.remove(item.id))" />
      </div>
      <p class="whitespace-pre-wrap break-words">{{ item.text }}</p>
    </div>
    <CommentBox v-if="isAnswering" label="Reply" placeholder="Write a reply" :send="answer" is-focused />
    <div class="flex gap-1">
      <UButton v-if="!isAnswering" label="Reply" icon="i-lucide-reply" size="xs" color="neutral" variant="ghost" @click="isAnswering = true" />
      <UButton :label="thread.resolvedAt ? 'Open again' : 'Resolve'" :icon="thread.resolvedAt ? 'i-lucide-rotate-ccw' : 'i-lucide-check'" size="xs" color="neutral" variant="ghost" :disabled="isBusy" @click="change(() => live.resolve(thread.id, !thread.resolvedAt))" />
    </div>
  </div>
</template>
