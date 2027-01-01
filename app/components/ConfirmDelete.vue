<script setup lang="ts">
defineProps<{ name: string; description?: string }>();
const emit = defineEmits<{ close: [confirmed: boolean] }>();
</script>

<template>
  <UModal :title="`Delete ${name}?`" :description="description ?? 'This can\'t be undone.'" @update:open="emit('close', false)">
    <template #footer>
      <UButton label="Delete" color="error" @click="emit('close', true)" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="emit('close', false)" />
    </template>
  </UModal>
</template>
