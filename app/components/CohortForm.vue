<script setup lang="ts">
/** Adds a cohort to a course, or changes `cohort`. */
const props = defineProps<{ courseId: string; cohort?: { id: string; name: string; startsAt: string | null; endsAt: string | null } }>();
const emit = defineEmits<{ saved: [id: string] }>();
const isOpen = defineModel<boolean>("open", { default: false });
const toast = useToast();
const isBusy = ref(false);
/** Days as a date field has them, in the instructor's own time. */
const form = reactive({ name: "", first: "", last: "" });

const pad = (number: number) => String(number).padStart(2, "0");
const toDay = (time: string | null, shift = 0) => {
  if (!time) return "";
  const date = new Date(+new Date(time) + shift);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
/** Midnight at the start of a day, or `after` it. */
const toTime = (day: string, after = 0) => {
  if (!day) return null;
  const date = new Date(`${day}T00:00`);
  date.setDate(date.getDate() + after);
  return date.toISOString();
};
watch(isOpen, (value) => value && Object.assign(form, { name: props.cohort?.name ?? "", first: toDay(props.cohort?.startsAt ?? null), last: toDay(props.cohort?.endsAt ?? null, -1) }));
const isBackwards = computed(() => !!form.first && !!form.last && form.last < form.first);

async function save() {
  isBusy.value = true;
  try {
    const body = { name: form.name, startsAt: toTime(form.first), endsAt: toTime(form.last, 1) };
    const { id } = await $fetch<{ id: string }>((props.cohort ? `/api/cohorts/${props.cohort.id}` : `/api/courses/${props.courseId}/cohorts`) as string, { method: props.cohort ? "PUT" : "POST", body });
    isOpen.value = false;
    emit("saved", id);
  } catch (e) {
    toast.add({ title: "Couldn't save the cohort", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" :title="cohort ? 'Edit cohort' : 'New cohort'" description="One run of this course, with its own students and dates.">
    <template #body>
      <form id="cohort" class="space-y-4" @submit.prevent="save">
        <UFormField label="Name"><UInput v-model="form.name" autofocus class="w-full" maxlength="200" placeholder="Semester 1, 2027" /></UFormField>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField label="First day" hint="Optional" help="Steps open from this day."><UInput v-model="form.first" type="date" class="w-full" /></UFormField>
          <UFormField label="Last day" hint="Optional" help="After it, students can look but not run." :error="isBackwards ? 'This is before the first day' : undefined"><UInput v-model="form.last" type="date" class="w-full" /></UFormField>
        </div>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="cohort" label="Save" :disabled="!form.name.trim() || isBackwards" :loading="isBusy" />
      <UButton label="Cancel" color="neutral" variant="ghost" @click="isOpen = false" />
    </template>
  </UModal>
</template>
