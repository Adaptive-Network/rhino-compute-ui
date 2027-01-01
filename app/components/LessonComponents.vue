<script setup lang="ts">
import { usedComponents } from "#shared/courses";
import type { NodePenDocument, NodeTemplate } from "#shared/nodepen";

/** The components that students get: those in the starting definition and the finished version. */
const props = defineProps<{ definitionId: string; solutionId: string | null; workspaceId: string }>();
const { data, error } = useAsyncData(() => `lesson-components-${props.definitionId}-${props.solutionId}`, async () => {
  const scripts = [props.definitionId, props.solutionId].filter((id) => id !== null);
  const [templates, ...definitions] = await Promise.all([
    $fetch<NodeTemplate[]>(`/api/workspaces/${props.workspaceId}/templates` as string),
    ...scripts.map((id) => $fetch<{ document: NodePenDocument }>(`/api/definitions/${id}` as string)),
  ]);
  const used = usedComponents(...definitions.map((definition) => definition.document));
  return { isEmpty: !used.size, names: templates.filter((template) => used.has(template.guid)).map(({ guid, name }) => ({ guid, name })).sort((a, b) => a.name.localeCompare(b.name)) };
}, { getCachedData: () => undefined });
</script>

<template>
  <div class="space-y-2">
    <h3 class="text-sm font-medium">Components for students</h3>
    <p v-if="error" class="text-sm text-error">Couldn't load the components: {{ errorText(error) }}</p>
    <template v-else-if="data">
      <p class="text-sm text-muted">{{ data.isEmpty ? "Your script is empty, so students can use everything in its workspace. Once it has components, students get only those." : "Students can use only what is in your starting definition and finished version. Change those, and this list follows. You always have every component in your own definitions." }}</p>
      <ul v-if="data.names.length" class="flex flex-wrap gap-1.5">
        <li v-for="item in data.names" :key="item.guid"><UBadge :label="item.name" color="neutral" variant="subtle" /></li>
      </ul>
    </template>
    <USkeleton v-else class="h-6 w-64" />
  </div>
</template>
