<script setup lang="ts">
/** A small circle that fills up, with the numbers behind it when you press it. The slot says what they mean. */
const props = defineProps<{ value: number; max: number; label: string; text?: string; color?: "primary" | "success" | "warning" | "error" }>();
const RADIUS = 7;
const length = 2 * Math.PI * RADIUS;
const share = computed(() => Math.min(1, props.max ? props.value / props.max : 0));
const colors = { primary: "text-primary", success: "text-success", warning: "text-warning", error: "text-error" };
</script>

<template>
  <UPopover :content="{ align: 'end' }" :ui="{ content: 'max-w-64 space-y-1 p-3 text-sm' }">
    <UButton color="neutral" variant="ghost" :aria-label="`${label}: ${value} of ${max}`">
      <svg viewBox="0 0 20 20" class="size-5 -rotate-90" fill="none" stroke-width="3" aria-hidden="true">
        <circle cx="10" cy="10" :r="RADIUS" class="stroke-(--ui-border-accented)" />
        <circle v-if="share" cx="10" cy="10" :r="RADIUS" stroke="currentColor" :class="colors[color ?? 'primary']" class="transition-[stroke-dashoffset] motion-reduce:transition-none" :stroke-dasharray="length" :stroke-dashoffset="length * (1 - share)" />
      </svg>
      <span v-if="text" class="tabular-nums">{{ text }}</span>
    </UButton>
    <template #content>
      <p class="font-medium text-highlighted">{{ label }}: {{ value }} of {{ max }}</p>
      <p class="text-muted"><slot /></p>
    </template>
  </UPopover>
</template>
