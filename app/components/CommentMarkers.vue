<script setup lang="ts">
import type { Thread } from "#shared/live";

/** Comments at the nodes that they are about. Goes in the editor's overlay, which keeps them on their nodes. */
// @lat: [[live#Live sessions#On the canvas]]
const props = defineProps<{ live: ReturnType<typeof useLive>; nodeName: (id: string) => string | null; canStart: boolean }>();
const { threads, selection, comment } = props.live;

const open = computed(() => threads.value.filter((thread) => !thread.resolvedAt));
/** One marker per node, at the first node of a comment that is still there. */
const markers = computed(() => {
  const at = new Map<string, Thread[]>();
  for (const thread of open.value) {
    const node = thread.nodeIds.find((id) => props.nodeName(id));
    if (node) at.set(node, [...(at.get(node) ?? []), thread]);
  }
  return [...at];
});
const outlined = computed(() => [...new Set(open.value.flatMap((thread) => thread.nodeIds))]);

const isWriting = ref(false);
/** Stays what it was when writing began, whatever is selected meanwhile. */
const about = ref<string[]>([]);
const target = computed(() => (isWriting.value ? about.value : selection.value));
function write(isOpen: boolean) {
  if (isOpen) about.value = selection.value;
  isWriting.value = isOpen;
}
async function send(text: string) {
  await comment(text, about.value);
  isWriting.value = false;
}
</script>

<template>
  <NodePenNodeAnchor v-for="id in outlined" :key="`outline-${id}`" :node-id="id" placement="cover">
    <div class="pointer-events-none size-full rounded-(--card-radius) outline-2 outline-offset-4 outline-dashed outline-warning" />
  </NodePenNodeAnchor>
  <NodePenNodeAnchor v-for="[id, list] in markers" :key="id" :node-id="id">
    <UPopover :ui="{ content: 'w-80 max-h-96 space-y-4 overflow-y-auto p-3' }">
      <UButton icon="i-lucide-message-square" :label="String(list.length)" size="xs" color="warning" class="rounded-full" :aria-label="`${list.length} ${list.length === 1 ? 'comment' : 'comments'} on ${nodeName(id)}`" />
      <template #content>
        <CommentThread v-for="thread in list" :key="thread.id" :thread="thread" :live="live" />
      </template>
    </UPopover>
  </NodePenNodeAnchor>
  <NodePenNodeAnchor v-if="canStart && target[0]" :key="`new-${target[0]}`" :node-id="target[0]" placement="top-left">
    <UPopover :open="isWriting" :ui="{ content: 'w-80 p-3' }" @update:open="write">
      <UButton icon="i-lucide-message-square-plus" size="xs" class="rounded-full" :aria-label="target.length > 1 ? `Comment on ${target.length} nodes` : `Comment on ${nodeName(target[0])}`" />
      <template #content>
        <p v-if="target.length > 1" class="mb-2 text-sm text-muted">On {{ target.length }} nodes</p>
        <CommentBox label="Comment" placeholder="Write a comment" :send="send" is-focused />
      </template>
    </UPopover>
  </NodePenNodeAnchor>
</template>
