<script setup lang="ts">
/** Courses whose class list has the user, until they join. */
const toast = useToast();
const { data: cohorts } = useFetch("/api/me/cohorts", { key: "waiting-cohorts", getCachedData: () => undefined });
const joining = ref("");
async function join({ id, courseId }: { id: string; courseId: string }) {
  joining.value = id;
  try {
    await $fetch(`/api/cohorts/${id}/join`, { method: "POST" });
    await refreshNuxtData(["courses", "runs-today"]);
    await navigateTo(`/courses/${courseId}`);
  } catch (e) {
    toast.add({ title: "Couldn't join", description: errorText(e), color: "error" });
  } finally {
    joining.value = "";
  }
}
</script>

<template>
  <section v-if="cohorts?.length" class="space-y-4">
    <h2 class="text-lg font-semibold text-highlighted">Your instructor added you</h2>
    <ul class="node-card divide-y divide-default">
      <li v-for="cohort in cohorts" :key="cohort.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
        <div class="mr-auto min-w-0">
          <p class="font-semibold text-highlighted">{{ cohort.course }}</p>
          <p class="text-sm text-muted">{{ cohort.name }}, {{ formatDates(cohort) }}</p>
        </div>
        <UButton label="Join course" :loading="joining === cohort.id" :disabled="!!joining" @click="join(cohort)" />
      </li>
    </ul>
  </section>
</template>
