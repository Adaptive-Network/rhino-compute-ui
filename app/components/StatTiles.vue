<script setup lang="ts">
defineProps<{ tiles: { label: string; value?: string | null }[] }>();
</script>

<template>
  <dl class="node-card grid auto-cols-fr gap-px overflow-hidden bg-accented sm:grid-flow-col">
    <div v-for="{ label, value } in tiles" :key="label" class="bg-default px-4 py-3">
      <dt class="text-sm text-muted">{{ label }}</dt>
      <dd class="text-xl font-semibold text-highlighted">{{ value ?? "–" }}</dd>
    </div>
  </dl>
</template>
