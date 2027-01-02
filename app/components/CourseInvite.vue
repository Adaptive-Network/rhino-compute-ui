<script setup lang="ts">
/** The link of a course to send out. Anyone with it can register and join. */
const props = defineProps<{ course: { id: string; isPublished: boolean; isOpen: boolean; joinCode: string | null; organisation: string | null } }>();
const emit = defineEmits<{ changed: [] }>();
const toast = useToast();
const isBusy = ref(false);
async function setLink(isOn: boolean) {
  isBusy.value = true;
  try {
    await $fetch(`/api/courses/${props.course.id}/link`, { method: "PUT", body: { isOn } });
    emit("changed");
  } catch (e) {
    toast.add({ title: "Couldn't change the link", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
</script>

<template>
  <UModal title="Invite people" description="Anyone who has the link sees what is in the course, and can join it.">
    <UButton label="Invite" icon="i-lucide-user-plus" color="neutral" variant="outline" />
    <template #body>
      <div class="space-y-4">
        <JoinLink :code="course.joinCode" :disabled="isBusy" @change="setLink" />
        <p v-if="!course.isPublished" class="text-sm">The link works once you publish the course.</p>
        <p class="text-sm text-muted">A new link ends the old one. Who has joined already stays.<template v-if="course.isOpen && !course.organisation"> The course is in the public library too, so people can also find it there.</template></p>
      </div>
    </template>
  </UModal>
</template>
