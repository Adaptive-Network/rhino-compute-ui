<script setup lang="ts">
withDefaults(defineProps<{ name: string; description?: string; action?: string }>(), { action: "Delete" });
const emit = defineEmits<{ close: [confirmed: boolean] }>();
</script>

<template>
  <UModal :title="`${action} ${name}?`" :description="description ?? 'This can\'t be undone.'" @update:open="emit('close', false)">
    <template #footer>
      <UButton :label="action" color="error" @click="emit('close', true)" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="emit('close', false)" />
    </template>
  </UModal>
</template>
