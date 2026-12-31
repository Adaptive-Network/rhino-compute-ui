<script setup lang="ts">
import type { RunStatus } from "#shared/runs";

const props = defineProps<{ status: RunStatus }>();
const badge = computed(() => statusBadge(props.status));
</script>

<template>
  <UBadge :label="badge.label" :color="badge.color" :icon="badge.icon" variant="subtle" :ui="{ leadingIcon: status === 'running' ? 'animate-spin' : '' }" />
</template>
