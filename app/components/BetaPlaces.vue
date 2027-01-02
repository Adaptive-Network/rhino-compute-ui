<script setup lang="ts">
import { MAX_PLACES } from "#shared/roles";

/** How many people can register, and who did, for admins. */
// @lat: [[accounts#Accounts#Beta]]
const toast = useToast();
const { data: beta, error, refresh } = useFetch("/api/beta/people", { key: "beta-people", getCachedData: () => undefined });
const places = ref(0);
watch(beta, (value) => { if (value) places.value = value.places; }, { immediate: true });
const isBusy = ref(false);
async function attempt(action: () => Promise<unknown>) {
  isBusy.value = true;
  try {
    await action();
  } catch (e) {
    toast.add({ title: "That didn't work", description: errorText(e), color: "error" });
  } finally {
    await refresh();
    isBusy.value = false;
  }
}
const save = () => attempt(() => $fetch("/api/beta", { method: "PUT", body: { places: places.value } }));
const setBlocked = (email: string, isBlocked: boolean) => attempt(() => $fetch("/api/beta/people", { method: "PUT", body: { email, isBlocked } }));
const state = computed(() => {
  const { places: all = 0, used = 0 } = beta.value ?? {};
  if (!all) return "Closed. Only addresses in ALLOWED_EMAILS can sign in, and who registered before.";
  return used < all ? `Open. ${used} of ${all} places taken.` : `Full. ${used} of ${all} places taken.`;
});
</script>

<template>
  <section class="space-y-4">
    <div class="space-y-1">
      <h2 class="text-lg font-semibold text-highlighted">Beta</h2>
      <p class="text-muted">How many people can register on <NuxtLink to="/beta" class="underline">the beta page</NuxtLink>, or while joining a course. They can use the app at once. 0 closes it, and takes nobody's access away.</p>
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <div v-else-if="beta" class="node-card divide-y divide-default">
      <form class="flex flex-wrap items-end gap-3 p-4" @submit.prevent="save">
        <UFormField label="Places" :help="state"><UInputNumber v-model="places" :min="0" :max="MAX_PLACES" class="w-36" /></UFormField>
        <UButton type="submit" label="Save" class="mb-7" :disabled="places === beta.places" :loading="isBusy" />
      </form>
      <ul v-if="beta.people.length" class="divide-y divide-default">
        <li v-for="person in beta.people" :key="person.email" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <span class="min-w-0 flex-1 truncate">{{ person.email }}</span>
          <UBadge v-if="person.isBlocked" label="No access" color="warning" variant="subtle" />
          <span v-else class="text-sm text-muted max-sm:hidden">Registered {{ formatAgo(person.createdAt) }}</span>
          <UButton :label="person.isBlocked ? 'Give access back' : 'Take access away'" size="sm" color="neutral" variant="ghost" :disabled="isBusy" :aria-label="`${person.isBlocked ? 'Give access back to' : 'Take access away from'} ${person.email}`" @click="setBlocked(person.email, !person.isBlocked)" />
        </li>
      </ul>
    </div>
  </section>
</template>
