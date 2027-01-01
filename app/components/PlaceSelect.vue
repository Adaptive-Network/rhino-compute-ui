<script setup lang="ts">
/** Whose something new is: the user's own (`null`), or an organisation's. Shows nothing when there is no choice. */
const props = defineProps<{ own?: { label: string; description: string }; help: string }>();
const place = defineModel<string | null>({ required: true });
const { places } = useOrganisations();
// A select can't have an empty value.
const OWN = "own";
const items = computed(() => [...(props.own ? [{ value: OWN, label: props.own.label }] : []), ...places.value.map(({ id, name }) => ({ value: id, label: name }))]);
watch(items, (list) => {
  if (!props.own && !place.value) place.value = list[0]?.value ?? null;
}, { immediate: true });
</script>

<template>
  <UFormField v-if="places.length" label="Belongs to" :help="place ? help : own?.description">
    <USelect :model-value="place ?? OWN" :items="items" class="w-full" @update:model-value="(value) => (place = value === OWN ? null : value)" />
  </UFormField>
</template>
