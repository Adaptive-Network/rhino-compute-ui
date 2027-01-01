<script setup lang="ts">
import { ConfirmDelete } from "#components";
import { ORGANISATION_ROLES, ORGANISATION_TYPES, type OrganisationRoleChoice, type OrganisationType } from "#shared/roles";

const id = useRoute().params.id as string;
const url = `/api/organisations/${id}` as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { refresh: refreshList } = useOrganisations();
const { data: organisation, error, refresh } = await useFetch(`/api/organisations/${id}`, { key: `organisation-${id}`, getCachedData: () => undefined });
if (!organisation.value) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: error.value ? errorText(error.value) : "Organisation not found", fatal: true });
usePage(() => ({ title: organisation.value?.name ?? "Organisation", parent: { label: "Organisations", to: "/organisations" } }));

/** Only owners can make someone an owner. */
const choices = computed(() => Object.entries(ORGANISATION_ROLES).map(([value, { label }]) => ({ value: value as OrganisationRoleChoice, label })).filter(({ value }) => value !== "owner" || organisation.value?.canChangeOwners));
const isFixed = (role: OrganisationRoleChoice) => role === "owner" && !organisation.value?.canChangeOwners;
const canDelete = computed(() => organisation.value?.canChangeOwners);

async function attempt(title: string, action: () => Promise<unknown>) {
  try {
    await action();
    return true;
  } catch (e) {
    toast.add({ title, description: errorText(e), color: "error" });
    return false;
  } finally {
    await refresh();
  }
}
const setRole = (member: string, role: OrganisationRoleChoice) => attempt("Couldn't change the role", () => $fetch<unknown>(`${url}/members/${member}`, { method: "PUT", body: { role } }));
const removeMember = async (member: { id: string; email: string | null }) => {
  if (!(await confirm.open({ name: member.email ?? "this member", action: "Remove", description: "They lose the organisation's workspaces and courses. What they made there stays." }).result)) return;
  await attempt("Couldn't remove them", () => $fetch<unknown>(`${url}/members/${member.id}`, { method: "DELETE" }));
};

const email = ref("");
const role = ref<OrganisationRoleChoice>("student");
const isInviting = ref(false);
async function invite() {
  isInviting.value = true;
  await attempt("Couldn't invite them", async () => {
    const { canSignIn } = await $fetch<{ canSignIn: boolean }>(`${url}/invitations`, { method: "POST", body: { email: email.value, role: role.value } });
    toast.add(canSignIn
      ? { title: `Invited ${email.value}`, description: "No email is sent. Tell them to sign in and open Organisations.", color: "success" }
      : { title: "They can't sign in yet", description: `The invitation is ready, but ${email.value} isn't in ALLOWED_EMAILS.`, color: "warning" });
    email.value = "";
  });
  isInviting.value = false;
}
const withdraw = (invitation: string) => attempt("Couldn't take it back", () => $fetch<unknown>(`/api/invitations/${invitation}` as string, { method: "DELETE" }));

const types = Object.entries(ORGANISATION_TYPES).map(([value, rest]) => ({ value: value as OrganisationType, ...rest }));
const setType = (type: OrganisationType) => attempt("Couldn't change the type", () => $fetch<unknown>(url, { method: "PUT", body: { type } }));

const isRenaming = ref(false);
const name = ref("");
async function rename() {
  if (await attempt("Couldn't rename it", () => $fetch<unknown>(url, { method: "PUT", body: { name: name.value } }))) isRenaming.value = false;
  await refreshList();
}
async function leaveFor(action: "Leave" | "Delete") {
  const description = action === "Leave" ? "You lose its workspaces and courses. What you made there stays." : undefined;
  if (!(await confirm.open({ name: organisation.value!.name, action, description }).result)) return;
  const me = organisation.value!.members.find((member) => member.isMe)?.id ?? "me";
  try {
    await $fetch<unknown>(action === "Delete" ? url : `${url}/members/${me}`, { method: "DELETE" });
    await Promise.all([refreshList(), refreshNuxtData(["workspaces", "courses"])]);
    await navigateTo("/organisations");
  } catch (e) {
    toast.add({ title: action === "Delete" ? "Couldn't delete it" : "Couldn't leave", description: errorText(e), color: "error" });
  }
}
</script>

<template>
  <div v-if="organisation" class="space-y-10">
    <header class="flex flex-wrap items-center gap-2">
      <div class="mr-auto">
        <h1 class="flex items-center gap-3 text-2xl font-semibold text-highlighted">{{ organisation.name }} <UBadge v-if="organisation.type === 'education'" :label="ORGANISATION_TYPES.education.label" color="neutral" variant="subtle" /></h1>
        <p class="text-muted">{{ organisation.role ? `You are ${/^[aeiou]/i.test(organisation.role) ? "an" : "a"} ${ORGANISATION_ROLES[organisation.role].label.toLowerCase()} here` : "You aren't a member, but manage it as an admin of the app" }}</p>
      </div>
      <UButton v-if="organisation.canManage" label="Rename" icon="i-lucide-pencil" color="neutral" variant="ghost" @click="((name = organisation.name), (isRenaming = true))" />
      <UButton v-if="organisation.role" label="Leave" icon="i-lucide-log-out" color="neutral" variant="ghost" @click="leaveFor('Leave')" />
      <UButton v-if="canDelete" icon="i-lucide-trash-2" color="error" variant="ghost" aria-label="Delete this organisation" @click="leaveFor('Delete')" />
    </header>

    <template v-if="organisation.canManage">
      <section class="space-y-4">
        <div class="space-y-1">
          <h2 class="text-lg font-semibold text-highlighted">Members</h2>
          <p class="text-muted">Instructors share the organisation's workspaces and make courses in it. Admins also manage its members, plugins and every course.</p>
        </div>
        <ul class="node-card divide-y divide-default">
          <li v-for="member in organisation.members" :key="member.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
            <span class="w-full min-w-0 truncate font-semibold text-highlighted sm:w-auto sm:flex-1">{{ member.email ?? "You" }}<span v-if="member.isMe && member.email" class="font-normal text-muted"> (you)</span></span>
            <USelect :model-value="member.role" :items="isFixed(member.role) ? [{ value: 'owner', label: 'Owner' }] : choices" :disabled="isFixed(member.role)" class="w-52" :aria-label="`Role of ${member.email}`" @update:model-value="(value) => setRole(member.id, value as OrganisationRoleChoice)" />
            <UButton icon="i-lucide-user-minus" color="neutral" variant="ghost" :class="{ invisible: member.isMe || isFixed(member.role) }" :aria-label="`Remove ${member.email}`" @click="removeMember(member)" />
          </li>
        </ul>
      </section>

      <section class="space-y-4">
        <h2 class="text-lg font-semibold text-highlighted">Invite someone</h2>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="invite">
          <UFormField label="Email" class="min-w-56 flex-1"><UInput v-model="email" type="email" class="w-full" required /></UFormField>
          <UFormField label="Role"><USelect v-model="role" :items="choices" class="w-52" /></UFormField>
          <UButton type="submit" label="Invite" :loading="isInviting" />
        </form>
        <ul v-if="organisation.invitations.length" class="node-card divide-y divide-default">
          <li v-for="invitation in organisation.invitations" :key="invitation.id" class="flex flex-wrap items-center gap-3 px-4 py-2">
            <span class="w-full min-w-0 truncate sm:w-auto sm:flex-1">{{ invitation.email }}</span>
            <span class="text-sm text-muted">{{ ORGANISATION_ROLES[invitation.role].label }}, invited {{ formatAgo(invitation.createdAt) }}</span>
            <UButton icon="i-lucide-x" color="neutral" variant="ghost" :aria-label="`Take back the invitation of ${invitation.email}`" @click="withdraw(invitation.id)" />
          </li>
        </ul>
      </section>
    </template>

    <section v-if="organisation.canChangeType" class="space-y-4">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Type</h2>
        <p class="text-muted">Only admins of the app can change this.</p>
      </div>
      <URadioGroup :model-value="organisation.type" :items="types" aria-label="Type" @update:model-value="(value) => setType(value as OrganisationType)" />
    </section>

    <UModal v-model:open="isRenaming" title="Rename organisation" description="Everyone in it sees the new name.">
      <template #body>
        <form id="rename" @submit.prevent="rename"><UFormField label="Name"><UInput v-model="name" autofocus class="w-full" maxlength="200" /></UFormField></form>
      </template>
      <template #footer>
        <UButton type="submit" form="rename" label="Save" :disabled="!name.trim()" />
        <UButton label="Cancel" color="neutral" variant="ghost" @click="isRenaming = false" />
      </template>
    </UModal>
  </div>
</template>
