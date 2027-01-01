<script setup lang="ts">
import type { NodeTemplate } from "#shared/nodepen";

/** Chooses components by category. The value is a list of guids, or null for all. */
const props = defineProps<{ templates: NodeTemplate[] }>();
const chosen = defineModel<string[] | null>({ required: true });
const search = ref("");

const set = computed(() => new Set(chosen.value));
const categories = computed(() => {
  const found = new Map<string, NodeTemplate[]>();
  const term = search.value.trim().toLowerCase();
  for (const template of props.templates) {
    if (term && !`${template.name} ${template.category} ${template.subcategory}`.toLowerCase().includes(term)) continue;
    const name = template.category || "Other";
    found.set(name, [...(found.get(name) ?? []), template]);
  }
  return [...found].sort(([a], [b]) => a.localeCompare(b)).map(([name, items]) => {
    const count = items.filter((item) => set.value.has(item.guid)).length;
    return { name, items: items.sort((a, b) => a.name.localeCompare(b.name)), count, state: count === 0 ? false : count === items.length ? true : ("indeterminate" as const) };
  });
});
function choose(items: NodeTemplate[], isChosen: boolean) {
  const next = new Set(set.value);
  for (const { guid } of items) isChosen ? next.add(guid) : next.delete(guid);
  chosen.value = [...next];
}
</script>

<template>
  <div class="space-y-3">
    <URadioGroup
      :model-value="chosen ? 'some' : 'all'"
      :items="[{ label: 'All components of the workspace', value: 'all' }, { label: 'Only the ones I choose', value: 'some' }]"
      @update:model-value="(value) => { chosen = value === 'all' ? null : [] }"
    />
    <template v-if="chosen">
      <UInput v-model="search" icon="i-lucide-search" placeholder="Search components" aria-label="Search components" class="w-full" />
      <ul class="max-h-80 divide-y divide-default overflow-y-auto rounded-md border border-default">
        <li v-for="category in categories" :key="category.name">
          <UCollapsible :default-open="!!search" :key="String(!!search)">
            <div class="flex items-center gap-3 px-3 py-2">
              <UCheckbox :model-value="category.state" :aria-label="`All of ${category.name}`" @click.stop @update:model-value="(value) => choose(category.items, value === true)" />
              <span class="font-medium">{{ category.name }}</span>
              <span class="ml-auto text-sm text-muted tabular-nums">{{ category.count }} of {{ category.items.length }}</span>
              <UIcon name="i-lucide-chevron-down" class="size-4" />
            </div>
            <template #content>
              <div class="grid gap-2 px-3 pb-3 pl-10 sm:grid-cols-2">
                <UCheckbox v-for="item in category.items" :key="item.guid" :label="item.name" :model-value="set.has(item.guid)" @update:model-value="(value) => choose([item], value === true)" />
              </div>
            </template>
          </UCollapsible>
        </li>
      </ul>
      <p class="text-sm text-muted">{{ chosen.length }} chosen. Those in the starting definition are always there.</p>
    </template>
  </div>
</template>
