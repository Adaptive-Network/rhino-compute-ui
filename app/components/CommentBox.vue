<script setup lang="ts">
import { MAX_COMMENT } from "#shared/live";

/** Where a comment or an answer is written. It keeps the text when sending fails. */
const props = defineProps<{ label: string; placeholder: string; send: (text: string) => Promise<void>; isFocused?: boolean }>();
const text = ref("");
const isBusy = ref(false);
const toast = useToast();
async function submit() {
  if (!text.value.trim() || isBusy.value) return;
  isBusy.value = true;
  try {
    await props.send(text.value);
    text.value = "";
  } catch (e) {
    toast.add({ title: "Couldn't send it", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <form class="space-y-2" @submit.prevent="submit">
    <UTextarea v-model="text" :aria-label="placeholder" :placeholder="placeholder" :maxlength="MAX_COMMENT" :rows="2" :autofocus="isFocused" autoresize class="w-full" @keydown.ctrl.enter.prevent="submit" @keydown.meta.enter.prevent="submit" />
    <UButton type="submit" :label="label" size="sm" :disabled="!text.trim()" :loading="isBusy" />
  </form>
</template>
