<script setup lang="ts">
import type { EditorToolbarItem } from "@nuxt/ui";
import { ConfirmDelete } from "#components";

const id = useRoute().params.id as string;
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const { data: step, error } = await useFetch(`/api/steps/${id}`, { key: `step-${id}`, getCachedData: () => undefined });
if (!step.value?.setup) throw createError({ statusCode: error.value?.status ?? 404, statusMessage: error.value ? errorText(error.value) : "Step not found", fatal: true });
const { title, content, needsRun, setup, courseId, instructions } = step.value;
usePage(() => ({ title: `Edit ${title}`, parent: { label: step.value!.course, to: `/courses/${courseId}` }, courseId }));

const form = reactive({ title, content, needsRun, definitionId: setup.definitionId, solutionId: setup.solutionId });
const saved = ref(JSON.stringify(form));
const isChanged = computed(() => JSON.stringify(form) !== saved.value);

// ---- The editor's setup ------------------------------------------------------------------------------------
const NONE = "none";
const { data: all, refresh: refreshDefinitions } = await useFetch("/api/definitions", { key: "definitions", getCachedData: () => undefined });
/** Of the course's organisation, or else the instructor's own. */
const definitions = computed(() => all.value?.filter((item) => item.organisationId === (step.value?.setup?.organisationId ?? null)));
const start = computed(() => definitions.value?.find((item) => item.id === form.definitionId));
/** An admin sees that there is one, but it belongs to the instructor. */
const isSomeoneElses = !!setup.definitionId && !start.value;
const startItems = computed(() => [{ label: "No editor, only text", value: NONE }, ...(definitions.value ?? []).map((item) => ({ label: `${item.name} (${item.workspace})`, value: item.id }))]);
/** Only from the same workspace, because students get the components of both there. */
const solutionItems = computed(() => [{ label: "None", value: NONE }, ...(definitions.value ?? []).filter((item) => item.workspaceId === start.value?.workspaceId && item.id !== form.definitionId).map((item) => ({ label: item.name, value: item.id }))]);
const solution = computed(() => solutionItems.value.find((item) => item.value === form.solutionId));
function chooseStart(value: string) {
  form.definitionId = value === NONE ? null : value;
  if (!solution.value) form.solutionId = null;
}
const isNewOpen = reactive({ start: false, solution: false });
/** Chooses a definition that was just made, and opens it. Its back button leads here again. */
async function chooseNew(what: "start" | "solution", definitionId: string) {
  await refreshDefinitions();
  if (what === "start") chooseStart(definitionId);
  else form.solutionId = definitionId;
  if (await save()) await navigateTo(inEditor(definitionId));
}
const inEditor = (definitionId: string) => ({ path: `/definitions/${definitionId}`, query: { step: id } });

const toolbar: EditorToolbarItem[][] = [
  [{ kind: "heading", level: 2, icon: "i-lucide-heading-2", "aria-label": "Heading" }, { kind: "heading", level: 3, icon: "i-lucide-heading-3", "aria-label": "Small heading" }],
  [{ kind: "mark", mark: "bold", icon: "i-lucide-bold", "aria-label": "Bold" }, { kind: "mark", mark: "italic", icon: "i-lucide-italic", "aria-label": "Italic" }, { kind: "mark", mark: "code", icon: "i-lucide-code", "aria-label": "Code" }],
  [{ kind: "bulletList", icon: "i-lucide-list", "aria-label": "List" }, { kind: "orderedList", icon: "i-lucide-list-ordered", "aria-label": "Numbered list" }, { kind: "blockquote", icon: "i-lucide-text-quote", "aria-label": "Quote" }, { kind: "codeBlock", icon: "i-lucide-square-code", "aria-label": "Code block" }],
  [{ kind: "link", icon: "i-lucide-link", "aria-label": "Link" }, { kind: "image", icon: "i-lucide-image", "aria-label": "Image from the web" }],
];

// ---- Saving ------------------------------------------------------------------------------------------------
const isBusy = ref(false);
async function save() {
  isBusy.value = true;
  const now = JSON.stringify(form);
  try {
    await $fetch(`/api/steps/${id}`, { method: "PUT", body: JSON.parse(now) });
    saved.value = now;
    toast.add({ title: "Step saved", color: "success" });
    return true;
  } catch (e) {
    toast.add({ title: "Couldn't save the step", description: errorText(e), color: "error" });
    return false;
  } finally {
    isBusy.value = false;
  }
}
async function tryIt() {
  if (!isChanged.value || (await save())) await navigateTo(`/steps/${id}`);
}
async function editInstructions() {
  if (!isChanged.value || (await save())) await navigateTo(`/steps/${id}/instructions`);
}
let isRemoved = false;
async function remove() {
  if (!(await confirm.open({ name: form.title, description: "The work of students on this step goes too. This can't be undone." }).result)) return;
  try {
    await $fetch(`/api/courses/${courseId}/items/${id}` as string, { method: "DELETE" });
    isRemoved = true;
    await navigateTo(`/courses/${courseId}`);
  } catch (e) {
    toast.add({ title: "Couldn't delete the step", description: errorText(e), color: "error" });
  }
}
onBeforeRouteLeave(() => isRemoved || !isChanged.value || window.confirm("Your changes to this step aren't saved. Leave anyway?"));
</script>

<template>
  <form v-if="step" class="space-y-8" @submit.prevent="save">
    <div class="space-y-2">
      <UButton :to="`/courses/${courseId}`" :label="step.course" icon="i-lucide-arrow-left" color="neutral" variant="link" class="px-0" />
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="text-sm text-muted"><template v-if="step.chapter">{{ step.chapter }}, </template>{{ step.lesson }}</p>
          <h1 class="text-2xl font-semibold text-highlighted">Edit step</h1>
        </div>
        <div class="flex gap-2">
          <UButton label="Delete" color="error" variant="ghost" @click="remove" />
          <UButton label="Try it" icon="i-lucide-eye" color="neutral" variant="outline" @click="tryIt" />
          <UButton type="submit" label="Save" :disabled="!form.title.trim() || !isChanged" :loading="isBusy" />
        </div>
      </div>
    </div>

    <section class="node-card space-y-5 p-5">
      <UFormField label="Title"><UInput v-model="form.title" class="w-full" maxlength="200" /></UFormField>
      <UFormField label="Text">
        <UEditor v-slot="{ editor }" v-model="form.content" content-type="markdown" placeholder="Explain what to do" class="w-full rounded-md border border-default" :ui="{ base: 'min-h-60 p-4 sm:px-4' }">
          <UEditorToolbar :editor="editor" :items="toolbar" class="flex-wrap border-b border-default p-1" />
        </UEditor>
      </UFormField>
    </section>

    <section class="node-card space-y-5 p-5">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold text-highlighted">Editor</h2>
        <p class="text-muted">Every student gets a copy of the starting definition. It runs in that definition's workspace, with its plugins, and each student's runs count towards their own spend.</p>
      </div>
      <p v-if="isSomeoneElses" class="text-muted">The starting definition and its components belong to the instructor of this course, so only they can change them.</p>
      <template v-else>
        <UFormField label="Starting definition" help="Choose one of yours, or make a new one. Later changes to it reach students who haven't started yet.">
          <div class="flex gap-2">
            <USelect :model-value="form.definitionId ?? NONE" :items="startItems" class="w-full min-w-0 max-w-md" @update:model-value="(value) => chooseStart(value as string)" />
            <UButton v-if="start" :to="inEditor(start.id)" label="Open" icon="i-lucide-workflow" color="neutral" variant="outline" aria-label="Open the starting definition" />
            <UButton label="New" icon="i-lucide-plus" color="neutral" variant="outline" aria-label="New starting definition" :disabled="!form.title.trim()" @click="isNewOpen.start = true" />
          </div>
        </UFormField>
        <UFormField v-if="start" label="Finished version" help="Optional, and never shown to students. They do get its components, so they can build what you left out.">
          <div class="flex gap-2">
            <USelect :model-value="form.solutionId ?? NONE" :items="solutionItems" class="w-full min-w-0 max-w-md" aria-label="Finished version" @update:model-value="(value) => { form.solutionId = value === NONE ? null : (value as string) }" />
            <UButton v-if="form.solutionId && solution" :to="inEditor(form.solutionId)" label="Open" icon="i-lucide-workflow" color="neutral" variant="outline" aria-label="Open the finished version" />
            <UButton label="New" icon="i-lucide-plus" color="neutral" variant="outline" aria-label="New finished version" :disabled="!form.title.trim()" @click="isNewOpen.solution = true" />
          </div>
        </UFormField>
        <NewDefinition v-model:open="isNewOpen.start" from="empty" :name="form.title.trim()" :workspace-id="start?.workspaceId" :organisation-id="setup.organisationId ?? null" @created="(definitionId: string) => chooseNew('start', definitionId)" />
        <NewDefinition
          v-if="start" v-model:open="isNewOpen.solution" from="copy" :copy-of="{ id: start.id, label: 'Copy of the starting definition' }"
          :name="`${form.title.trim().slice(0, 180)} (finished)`" :workspace-id="start.workspaceId" is-workspace-fixed @created="(definitionId: string) => chooseNew('solution', definitionId)"
        />
        <StepComponents v-if="start" :definition-id="start.id" :solution-id="form.solutionId" :workspace-id="start.workspaceId" :instructions="instructions" />
      </template>
      <UFormField v-if="form.definitionId" label="Instructions" help="A pointer in the editor shows students what to do, one thing at a time: click an output, drag a wire, add a component.">
        <div class="flex items-center gap-3">
          <UButton :label="instructions.length ? 'Edit instructions' : 'Make instructions'" icon="i-lucide-mouse-pointer-click" color="neutral" variant="outline" @click="editInstructions" />
          <span class="text-sm text-muted">{{ instructions.length ? `${instructions.length} now` : "None yet" }}</span>
        </div>
      </UFormField>
      <USwitch v-if="form.definitionId" v-model="form.needsRun" label="Needs a successful run" description="Students can only mark the step as done after their definition has run" />
    </section>
  </form>
</template>
