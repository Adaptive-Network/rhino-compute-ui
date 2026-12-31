<script setup lang="ts">
const mode = useColorMode();
const isDark = computed(() => mode.value === "dark");
</script>

<template>
  <UButton :icon="isDark ? 'i-lucide-sun' : 'i-lucide-moon'" color="neutral" variant="ghost" :aria-label="isDark ? 'Use the light theme' : 'Use the dark theme'" @click="mode.preference = isDark ? 'light' : 'dark'" />
</template>
