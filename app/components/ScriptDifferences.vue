<script setup lang="ts">
import type { Difference, Part } from "#shared/compare";

/** `solutionId` is only there for who can open it. What a student's script has that the finished version doesn't, and the other way round. Only for who teaches it. */
const props = defineProps<{ definitionId: string; solutionId: string | null; revision: number }>();
const emit = defineEmits<{ find: [nodeId: string]; close: [] }>();
const { data, error, refresh } = useFetch(() => `/api/definitions/${props.definitionId}/differences`, { key: `differences-${props.definitionId}`, getCachedData: () => undefined });
watch(() => props.revision, () => refresh());

const LABELS: Record<Part, string> = { components: "Components", connections: "Connections", values: "Values and settings" };
const groups = computed(() => (Object.keys(LABELS) as Part[]).map((part) => ({
  part, label: LABELS[part], ...data.value!.match.parts[part], items: data.value!.differences.filter((item) => item.part === part),
})).filter((group) => group.total || group.items.length));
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
        {{ data.differences.length ? "A difference isn't always a mistake: another script can give the same result." : "There is no difference, apart from where things are." }}
        <NuxtLink v-if="solutionId" :to="`/definitions/${solutionId}`" class="underline">Open the finished version</NuxtLink>
      </p>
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
