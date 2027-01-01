<script setup lang="ts">
useAppTheme();
useHead({ titleTemplate: (title) => (title ? `${title} · Rhino Compute` : "Rhino Compute") });
</script>

<template>
  <UApp :tooltip="{ delayDuration: 300 }">
    <NuxtLoadingIndicator color="var(--color-mint-400)" />
    <NuxtLayout><NuxtPage /></NuxtLayout>
  </UApp>
</template>
