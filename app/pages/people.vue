<script setup lang="ts">
import { ROLES, type RoleChoice } from "#shared/roles";

usePage("People");
const toast = useToast();
const { data: people, error, refresh } = useFetch("/api/users", { key: "people", getCachedData: () => undefined });
const items = Object.entries(ROLES).map(([value, { label }]) => ({ value, label }));

async function setRole(id: string, role: RoleChoice) {
  try {
    await $fetch(`/api/users/${id}`, { method: "PUT", body: { role } });
  } catch (e) {
    toast.add({ title: "Couldn't change the role", description: errorText(e), color: "error" });
  }
  await refresh();
}
</script>

<template>
  <div class="space-y-6">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold text-highlighted">People</h1>
      <p class="text-muted">Everyone who has signed in, and what they are in the global organisation. New people can join courses there and make their own. To stop someone from teaching, make them a student.</p>
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <ul v-if="people?.length" class="node-card divide-y divide-default">
      <li v-for="person in people" :key="person.id" class="flex flex-wrap items-center gap-4 px-4 py-3">
        <span class="min-w-0 flex-1 truncate font-semibold text-highlighted">{{ person.email ?? "Unknown until they sign in again" }}</span>
        <span class="text-sm text-muted max-sm:hidden">Joined {{ formatAgo(person.createdAt) }}</span>
        <UTooltip :disabled="!person.isFixed" text="The first address in ALLOWED_EMAILS is always an admin">
          <USelect :model-value="person.role" :items="items" :disabled="person.isFixed" class="w-52" :aria-label="`Role of ${person.email}`" @update:model-value="(role) => setRole(person.id, role as RoleChoice)" />
        </UTooltip>
      </li>
    </ul>
    <BetaPlaces />
  </div>
</template>
