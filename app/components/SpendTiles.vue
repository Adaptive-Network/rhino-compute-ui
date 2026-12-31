<script setup lang="ts">
import type { Spend } from "#shared/runs";

/** Estimated spend. Put a note in the slot for what is and isn't in it here. */
const props = defineProps<{ spend?: Spend; source?: "vercel" | "local" }>();
const tiles = computed(() => [
  { label: "Vercel", value: props.spend && formatUsd(props.spend.vercelUsd) },
  { label: "Rhino Compute", value: props.spend && formatUsd(props.spend.rhinoUsd) },
  { label: "Total", value: props.spend && formatUsd(props.spend.vercelUsd + props.spend.rhinoUsd) },
]);
</script>

<template>
  <div class="space-y-3">
    <StatTiles :tiles />
    <p class="text-sm text-muted">
      Estimated from what each sandbox used and list prices, so your invoices can differ. <slot />
      <template v-if="source === 'local'"> Runs on your own Compute aren't counted.</template>
    </p>
  </div>
</template>
