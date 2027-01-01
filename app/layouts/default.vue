<script setup lang="ts">
const page = useCurrentPage();
const { data: status } = useFetch("/api/status", { key: "status" });
</script>

<template>
  <!-- The page itself scrolls, not a part of it, so that going back finds the same place and a phone can hide its bars. -->
  <UDashboardGroup unit="rem" class="static min-h-dvh overflow-visible">
    <AppSidebar />
    <div class="relative flex min-w-0 flex-1 flex-col" :class="page.isFull && 'h-dvh'">
      <div v-if="!page.isFull" class="canvas-grid pointer-events-none absolute inset-x-0 top-0 h-88" aria-hidden="true" />
      <main class="relative flex-1" :class="page.isFull ? 'min-h-0' : 'mx-auto w-full max-w-5xl space-y-6 px-4 py-8'">
        <UAlert
          v-if="status?.missing.length && !page.isFull"
          icon="i-lucide-plug-zap"
          color="warning"
          variant="subtle"
          title="You can edit, but not run yet"
          :description="`Missing settings: ${status.missing.join(', ')}. INSTRUCTIONS.md explains each one.`"
        />
        <slot />
      </main>
      <AppFooter />
    </div>
  </UDashboardGroup>
</template>
