<script setup lang="ts">
const id = useRoute().params.id as string;
const { data: definitions, error } = await useFetch("/api/definitions", { key: "definitions", getCachedData: () => undefined });
const definition = computed(() => definitions.value?.find((item) => item.id === id));
if (!definition.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: error.value ? errorText(error.value) : "Definition not found", fatal: true });
usePage(() => ({ title: "Runs", parent: { label: definition.value?.name ?? "Definition", to: `/definitions/${id}` } }));
</script>

<template>
  <div v-if="definition" class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <h1 class="min-w-0 truncate text-2xl font-semibold text-highlighted">Runs of {{ definition.name }}</h1>
      <UButton :to="`/definitions/${id}`" label="Open in editor" icon="i-lucide-workflow" color="neutral" variant="outline" />
    </div>
    <RunsTable :definition-id="id" />
  </div>
</template>
