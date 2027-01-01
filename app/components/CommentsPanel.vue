<script setup lang="ts">
import type { Thread } from "#shared/live";

/** All comments on a student's work. Without nodes selected, a new one is about the whole script. */
const props = defineProps<{ live: ReturnType<typeof useLive>; nodeName: (id: string) => string | null }>();
const emit = defineEmits<{ close: []; show: [nodeIds: string[]] }>();
const { threads, selection, comment } = props.live;
const isShowingResolved = ref(false);
const resolvedCount = computed(() => threads.value.filter((thread) => thread.resolvedAt).length);
const shown = computed(() => threads.value.filter((thread) => isShowingResolved.value || !thread.resolvedAt));
const names = (ids: string[]) => {
  const there = ids.flatMap((id) => props.nodeName(id) ?? []);
  return there.length > 2 ? `${there.slice(0, 2).join(", ")} and ${there.length - 2} more` : there.join(" and ");
};
const subject = (thread: Thread) => names(thread.nodeIds) || "Deleted nodes";
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <h2 class="font-semibold text-highlighted">Comments</h2>
      <UButton icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Close" @click="emit('close')" />
    </div>
    <div class="space-y-2">
      <p class="text-sm text-muted">{{ names(selection) ? `On ${names(selection)}` : "On the whole script. Select nodes to comment on those." }}</p>
      <CommentBox label="Comment" placeholder="Write a comment" :send="(text) => comment(text, selection)" />
    </div>
    <ul v-if="shown.length" class="space-y-3">
      <li v-for="thread in shown" :key="thread.id" class="rounded-(--card-radius) border border-default p-3" :class="thread.resolvedAt && 'opacity-70'">
        <UButton v-if="thread.nodeIds.length" :label="subject(thread)" icon="i-lucide-locate" size="xs" color="neutral" variant="soft" class="mb-2 max-w-full" :disabled="!names(thread.nodeIds)" @click="emit('show', thread.nodeIds)" />
        <CommentThread :thread="thread" :live="live" />
      </li>
    </ul>
    <p v-else class="text-sm text-muted">{{ resolvedCount ? "Everything is resolved." : "No comments yet." }}</p>
    <UButton v-if="resolvedCount" :label="isShowingResolved ? 'Hide resolved' : `Show ${resolvedCount} resolved`" size="sm" color="neutral" variant="link" class="p-0" @click="isShowingResolved = !isShowingResolved" />
  </div>
</template>
