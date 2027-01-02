<script setup lang="ts">
/** A link that lets people join, for who can hand it out: to copy, replace or turn off. */
const props = defineProps<{ code: string | null; disabled?: boolean }>();
const emit = defineEmits<{ change: [isOn: boolean] }>();
const toast = useToast();
const link = computed(() => (props.code ? `${window.location.origin}/join/${props.code}` : ""));
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    toast.add({ title: "Copied the link", color: "success" });
  } catch {
    toast.add({ title: "Couldn't copy it", description: "Select the link and copy it yourself.", color: "error" });
  }
}
</script>

<template>
  <div v-if="link" class="flex flex-wrap gap-2">
    <UInput :model-value="link" readonly class="min-w-56 flex-1" aria-label="Join link" />
    <UButton label="Copy" icon="i-lucide-copy" @click="copy" />
    <UButton label="New link" color="neutral" variant="outline" :disabled="disabled" @click="emit('change', true)" />
    <UButton label="Turn off" color="neutral" variant="ghost" :disabled="disabled" @click="emit('change', false)" />
  </div>
  <UButton v-else label="Make a link" icon="i-lucide-link" color="neutral" variant="outline" :disabled="disabled" @click="emit('change', true)" />
</template>
