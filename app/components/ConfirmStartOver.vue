<script setup lang="ts">
const emit = defineEmits<{ close: [confirmed: boolean] }>();
</script>

<template>
  <UModal title="Start over?" description="Your definition goes back to how the lesson started. You can still undo it while this page is open." @update:open="emit('close', false)">
    <template #footer>
      <UButton label="Start over" @click="emit('close', true)" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="emit('close', false)" />
    </template>
  </UModal>
</template>
