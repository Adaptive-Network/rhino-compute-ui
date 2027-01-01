<script setup lang="ts">
import type { NodeHighlight } from "@adaptive-network/nodepen-core";
import type { Difference, Part, Result } from "#shared/compare";

/** `solutionId` is only there for who can open it. What a student's script has that the finished version doesn't, and the other way round. Only for who teaches it. */
const props = defineProps<{ definitionId: string; solutionId: string | null; revision: number; runId: string | null }>();
const emit = defineEmits<{ find: [nodeId: string]; highlight: [highlights: NodeHighlight[]]; close: [] }>();
const { data, error, refresh } = useFetch(() => `/api/definitions/${props.definitionId}/differences`, { key: `differences-${props.definitionId}`, getCachedData: () => undefined });
watch(() => [props.revision, props.runId], () => refresh());

/** What the outlines on the canvas mean, in the colours that NodePen gives them. */
const OUTLINES = [
  { tone: "warning", label: "Different", color: "var(--np-warn)" },
  { tone: "info", label: "Extra", color: "var(--np-info)" },
  { tone: "success", label: "Same output", color: "var(--np-accent-strong)" },
] as const;
/** One per node: a difference says more than an output that is the same. */
const highlights = computed(() => {
  const found = data.value;
  const tones = new Map<string, NodeHighlight["tone"]>();
  for (const { nodeId, isSame } of found?.outputs ?? []) if (nodeId && isSame) tones.set(nodeId, "success");
  for (const { nodeId, kind } of found?.differences ?? []) if (nodeId) tones.set(nodeId, kind === "extra" ? "info" : "warning");
  return [...tones].map(([nodeId, tone]): NodeHighlight => ({ nodeId, tone }));
});
const outlines = computed(() => OUTLINES.filter(({ tone }) => highlights.value.some((highlight) => highlight.tone === tone)));
watch(highlights, (found) => emit("highlight", found), { immediate: true });

const LABELS: Record<Part, string> = { components: "Components", connections: "Connections", values: "Values and settings" };
const groups = computed(() => (Object.keys(LABELS) as Part[]).map((part) => ({
  part, label: LABELS[part], ...data.value!.match.parts[part], items: data.value!.differences.filter((item) => item.part === part),
})).filter((group) => group.total || group.items.length));
const isEquivalent = computed(() => !!data.value?.match.outputs.total && data.value.match.outputs.placed === data.value.match.outputs.total);
const RESULTS = {
  same: { label: "Same result", color: "success" },
  different: { label: "Different result", color: "warning" },
  unclear: { label: "Can't compare result", color: "neutral" },
} as const satisfies Record<Result, object>;
const KINDS = {
  missing: { label: "Missing", color: "warning" },
  extra: { label: "Extra", color: "neutral" },
} as const;
const list = (texts: string[], none: string) => texts.join(" and ") || none;
const noneOf = (item: Difference) => (item.part === "connections" ? "nothing" : "not set");
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-2">
      <h2 class="font-semibold text-highlighted">Compared with the finished version</h2>
      <UButton icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Close" @click="emit('close')" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <template v-else-if="data">
      <p class="text-sm text-muted">
        {{ isEquivalent && data.differences.length ? "Built differently, but every output is worked out in the same way." : data.differences.length ? "A difference isn't always a mistake: another script can give the same result." : "There is no difference, apart from where things are." }}
        <NuxtLink v-if="solutionId" :to="`/definitions/${solutionId}`" class="underline">Open the finished version</NuxtLink>
      </p>
      <ul v-if="outlines.length" class="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Outlines on the canvas">
        <li v-for="outline in outlines" :key="outline.tone" class="flex items-center gap-1.5"><span class="size-3 rounded-sm" :style="{ background: outline.color }" />{{ outline.label }}</li>
      </ul>
      <section v-if="data.outputs.length" class="space-y-2">
        <h3 class="text-sm font-medium text-highlighted">Outputs</h3>
        <ul class="divide-y divide-default rounded-md border border-default text-sm">
          <li v-for="(output, i) in data.outputs" :key="i">
            <component :is="output.nodeId ? 'button' : 'div'" :type="output.nodeId ? 'button' : undefined" class="block w-full space-y-1 px-3 py-2 text-left" :class="output.nodeId && 'hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary'" :title="output.nodeId ? 'Show it on the canvas' : undefined" @click="output.nodeId && emit('find', output.nodeId)">
              <span class="flex items-start justify-between gap-2">
                <span class="min-w-0 break-words font-medium">{{ output.name }}</span>
                <UBadge v-if="data.results?.[i]" :label="RESULTS[data.results[i]!].label" :color="RESULTS[data.results[i]!].color" variant="subtle" size="sm" class="shrink-0" />
              </span>
              <span class="block text-muted">{{ output.isSame ? "Worked out in the same way" : "Worked out differently" }}</span>
            </component>
          </li>
        </ul>
        <p v-if="data.needs" class="text-sm text-muted">{{ data.needs === "finished" ? "Run the finished version once to compare results too." : "To compare results too, the student has to run this version." }}</p>
      </section>
      <section v-for="group in groups" :key="group.part" class="space-y-2">
        <h3 class="flex justify-between text-sm font-medium text-highlighted">{{ group.label }} <span class="tabular-nums font-normal text-muted">{{ group.placed }} of {{ group.total }}</span></h3>
        <ul v-if="group.items.length" class="divide-y divide-default rounded-md border border-default text-sm">
          <li v-for="(item, i) in group.items" :key="i">
            <component
              :is="item.nodeId ? 'button' : 'div'"
              :type="item.nodeId ? 'button' : undefined"
              class="block w-full space-y-1 px-3 py-2 text-left"
              :class="item.nodeId && 'hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary'"
              :title="item.nodeId ? 'Show it on the canvas' : undefined"
              @click="item.nodeId && emit('find', item.nodeId)"
            >
              <span class="flex items-start justify-between gap-2">
                <span class="min-w-0 break-words font-medium">{{ item.name }}<template v-if="item.port">, {{ item.port }}</template></span>
                <UBadge v-if="item.kind !== 'changed'" :label="KINDS[item.kind].label" :color="KINDS[item.kind].color" variant="subtle" size="sm" class="shrink-0" />
              </span>
              <span v-if="item.kind === 'changed'" class="grid grid-cols-[auto_1fr] gap-x-2 text-muted">
                <span>Student</span><span class="min-w-0 break-words text-default">{{ list(item.has, noneOf(item)) }}</span>
                <span>Finished</span><span class="min-w-0 break-words text-default">{{ list(item.wants, noneOf(item)) }}</span>
              </span>
            </component>
          </li>
        </ul>
      </section>
    </template>
    <p v-else class="text-sm text-muted">Comparing…</p>
  </div>
</template>
