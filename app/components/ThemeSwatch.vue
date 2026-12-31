<script setup lang="ts">
import type { Theme } from "#shared/themes";

/** A theme in small: its canvas with a node on it. */
defineProps<{ theme: Theme }>();
const themed = useThemed();
</script>

<template>
  <span v-bind="themed(theme)" class="flex h-10 items-center justify-center border border-default bg-muted" aria-hidden="true">
    <span class="h-5 w-10 border-2 border-(--outline) bg-(--np-node-fill,var(--ui-bg))" :style="{ borderRadius: 'min(var(--card-radius), 0.6rem)' }" />
  </span>
</template>
