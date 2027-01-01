<script setup lang="ts">
import { ORGANISATION_ROLES, ORGANISATION_TYPES, type OrganisationType } from "#shared/roles";

usePage("Organisations");
const toast = useToast();
const { organisations, invitations, canCreate, error, refresh } = useOrganisations();
onMounted(refresh);

const isCreating = ref(false);
const name = ref("");
const type = ref<OrganisationType>("general");
const types = Object.entries(ORGANISATION_TYPES).map(([value, rest]) => ({ value: value as OrganisationType, ...rest }));
const busy = ref("");
async function attempt(key: string, title: string, action: () => Promise<unknown>) {
  busy.value = key;
  try {
    await action();
  } catch (e) {
    toast.add({ title, description: errorText(e), color: "error" });
  } finally {
    busy.value = "";
  }
}
const create = () => attempt("create", "Couldn't make the organisation", async () => {
  const { id } = await $fetch<{ id: string }>("/api/organisations" as string, { method: "POST", body: { name: name.value, type: type.value } });
  await refresh();
  await navigateTo(`/organisations/${id}`);
});
const answer = (id: string, accept: boolean) => attempt(id, "Couldn't answer the invitation", async () => {
  await $fetch<unknown>((accept ? `/api/invitations/${id}/accept` : `/api/invitations/${id}`) as string, { method: accept ? "POST" : "DELETE" });
  // Their workspaces and courses are the user's to see now.
  await Promise.all([refresh(), refreshNuxtData(["workspaces", "courses"])]);
});
</script>

<template>
  <div class="space-y-8">
    <div class="flex items-center justify-between gap-4">
      <h1 class="text-2xl font-semibold text-highlighted">Organisations</h1>
      <UButton v-if="canCreate" label="New organisation" icon="i-lucide-plus" @click="isCreating = true" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />

    <section v-if="invitations.length" class="space-y-4">
      <h2 class="text-lg font-semibold text-highlighted">Invitations</h2>
      <ul class="node-card divide-y divide-default">
        <li v-for="invitation in invitations" :key="invitation.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
          <p class="mr-auto"><span class="font-semibold text-highlighted">{{ invitation.organisation }}</span> invited you as {{ ORGANISATION_ROLES[invitation.role].label.toLowerCase() }}</p>
          <UButton label="Join" :loading="busy === invitation.id" @click="answer(invitation.id, true)" />
          <UButton label="Decline" color="neutral" variant="ghost" :disabled="busy === invitation.id" @click="answer(invitation.id, false)" />
        </li>
      </ul>
    </section>

    <ul v-if="organisations.length" class="grid gap-6 sm:grid-cols-2">
      <li v-for="organisation in organisations" :key="organisation.id" class="node-card relative flex items-center justify-between gap-2 p-4 hover:bg-muted">
        <h2><NuxtLink :to="`/organisations/${organisation.id}`" class="font-semibold text-highlighted after:absolute after:inset-0">{{ organisation.name }}</NuxtLink></h2>
        <span class="text-sm text-muted">{{ organisation.role ? ORGANISATION_ROLES[organisation.role].label : "Not a member" }}</span>
      </li>
    </ul>
    <p v-else-if="!invitations.length" class="node-card px-6 py-16 text-center text-muted">{{ canCreate ? "Make an organisation to share workspaces and courses with its members." : "You aren't in an organisation. When someone invites you, you'll find it here." }}</p>

    <UModal v-model:open="isCreating" title="New organisation" description="Its members share workspaces and courses. You can invite them next.">
      <template #body>
        <form id="organisation" class="space-y-4" @submit.prevent="create">
          <UFormField label="Name"><UInput v-model="name" autofocus class="w-full" maxlength="200" /></UFormField>
          <URadioGroup v-model="type" legend="Type" :items="types" />
        </form>
      </template>
      <template #footer>
        <UButton type="submit" form="organisation" label="Save" :disabled="!name.trim()" :loading="busy === 'create'" />
        <UButton label="Cancel" color="neutral" variant="ghost" @click="isCreating = false" />
      </template>
    </UModal>
  </div>
</template>
