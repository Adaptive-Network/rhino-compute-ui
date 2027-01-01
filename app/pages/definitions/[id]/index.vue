<script setup lang="ts">
import { store } from "@adaptive-network/nodepen-core";
import type { Document, DocumentSolutionData, NodeHighlight, NodeTemplate as EditorTemplate } from "@adaptive-network/nodepen-core";
import { ConfirmStartOver } from "#components";
import type { NodePenDocument, NodeTemplate } from "#shared/nodepen";
import { highlightOf } from "#shared/themes";

const POLL_MS = 3000;
const route = useRoute();
const id = route.params.id as string;
const toast = useToast();
const mode = useColorMode();

const { data: loaded, error: loadError } = await useFetch(`/api/definitions/${id}`, { key: `definition-${id}`, getCachedData: () => undefined });
if (!loaded.value) throw createError({ statusCode: loadError.value?.status ?? 500, statusMessage: errorText(loadError.value), fatal: true });
const definition = useDefinition(loaded.value as unknown as Parameters<typeof useDefinition>[0]);
const { document, name, workspaceId, revision, match, state, error } = definition;
/** False for an instructor who looks at a student's work. */
const { isEditable, learner } = loaded.value;

// ---- Step -----------------------------------------------------------------------------------------------
// Work on a step has the text beside it, and the step decides on the components.
const { stepId } = loaded.value;
const { data: step, error: stepError, refresh: refreshStep } = await useFetch(`/api/steps/${stepId}`, { key: `step-${stepId}`, immediate: !!stepId, getCachedData: () => undefined });
if (stepId && !step.value) throw createError({ statusCode: stepError.value?.status ?? 500, statusMessage: errorText(stepError.value), fatal: true });
if (step.value?.isEnrolled && isEditable) useActiveTime(stepId!);
/** A student can start only so many runs a day in a course. The footer shows how many are left. */
const { data: today, refresh: refreshToday } = useRunsToday();
const isOutOfRuns = computed(() => isEditable && !!today.value?.courses.some((course) => course.id === step.value?.courseId && course.used >= course.limit));
/** An instructor came from the step that this definition is for, and goes back there. */
const editedStep = !stepId && typeof route.query.step === "string" ? `/steps/${encodeURIComponent(route.query.step)}/edit` : undefined;
const isStepOpen = ref(!!stepId && window.innerWidth >= 768);
/** Which instruction the student is at. Kept here, because the instructions make way while a run locks the editor. */
const instructionIndex = ref<number>();
const areInstructionsOpen = ref(isEditable && !!step.value?.instructions.length);
function toggleInstructions() {
  // From the first one when they were all done already. Those that are still done are passed over.
  instructionIndex.value ??= 0;
  areInstructionsOpen.value = !areInstructionsOpen.value;
}
const confirmStartOver = useOverlay().create(ConfirmStartOver);
async function startOver() {
  if (!(await confirmStartOver.open().result)) return;
  try {
    const start = await $fetch<NodePenDocument>(`/api/steps/${stepId}/document`);
    definition.change({ ...start, id, meta: { ...start.meta, name: name.value } });
    if (step.value?.instructions.length) {
      areInstructionsOpen.value = false;
      await nextTick();
      instructionIndex.value = 0;
      areInstructionsOpen.value = true;
    }
  } catch (e) {
    toast.add({ title: "Couldn't start over", description: errorText(e), color: "error" });
  }
}
// NodePen has its own class for dark mode. Its colours come from the variables that the user's theme puts on <html>.
usePage(() => ({
  title: name.value, isFull: true, courseId: step.value?.courseId,
  parent: step.value ? { label: step.value.course, to: `/courses/${step.value.courseId}` } : editedStep ? { label: "Edit step", to: editedStep } : { label: "Definitions", to: "/definitions" },
}));
useHead({ htmlAttrs: { class: () => (mode.value === "dark" ? "np-theme-dark" : undefined) } });

/** Whoever teaches the step can see what differs from its finished version. Students get only the numbers. */
const canCompare = computed(() => !!step.value?.canCompare);
const matchParts = computed(() => match.value && [
  { label: "Components", ...match.value.parts.components },
  { label: "Connections", ...match.value.parts.connections },
  { label: "Values and settings", ...match.value.parts.values },
].filter((part) => part.total));
/** All outputs follow from the same inputs in the same way, so how the script is laid out doesn't matter. */
const isEquivalent = computed(() => !!match.value?.outputs.total && match.value.outputs.placed === match.value.outputs.total);
/** What came out of the last run, compared on the server. Gone as soon as the script changes. */
const { data: results, refresh: refreshResults } = useFetch(`/api/definitions/${id}/results`, { key: `results-${id}`, immediate: !!match.value, getCachedData: () => undefined });
/** Selects nodes and brings them into view. */
function findNodes(nodeIds: string[]) {
  const found = nodeIds.filter((nodeId) => document.value.nodes[nodeId]);
  if (!found.length) return;
  const { dispatch } = store.getState();
  dispatch.selectNodes(found, "set");
  dispatch.revealNodes(found);
}

/** What the comparison points out on the canvas, while it is open. */
const differences = shallowRef<NodeHighlight[]>([]);

// ---- Workspace --------------------------------------------------------------------------------------------
const { data: workspaces } = await useFetch("/api/workspaces", { key: "workspaces" });
const { theme } = useUser();
const templates = shallowRef<NodeTemplate[] | null>(null);
watch(workspaceId, async (selected) => {
  try {
    const list = await $fetch<NodeTemplate[]>(stepId ? `/api/steps/${stepId}/templates?definitionId=${id}` : `/api/workspaces/${selected}/templates`);
    if (selected === workspaceId.value) templates.value = list;
  } catch (e) {
    toast.add({ title: "Couldn't load the components", description: errorText(e), color: "error" });
  }
}, { immediate: true });

const unknownNodes = computed(() => {
  if (!templates.value) return 0;
  const known = new Set(templates.value.map((template) => template.guid));
  return Object.values(document.value.nodes).filter((node) => node.templateId !== "cluster" && !known.has(node.templateId)).length;
});
const saveLabel = computed(() => ({ saved: "Saved", saving: "Saving", unsaved: "Editing", conflict: "Not saved", error: "Not saved" })[state.value]);

// The editor answers with update:document, like any other edit, so it is saved and can be undone.
// @lat: [[editors#Editors#Arranging]]
const arrange = () => store.getState().dispatch.arrangeNodes();

// ---- Running -------------------------------------------------------------------------------------------------
const { solution, skipped, show } = useSolution(() => highlightOf(theme.value, mode.value === "dark"));
const { data: runs, refresh: refreshRuns } = useFetch("/api/runs", { key: `runs-${id}`, query: { definitionId: id } });
/** What is at the right of the editor. */
const panel = ref<"runs" | "compare" | "comments" | null>(null);
const isPanelOpen = computed({ get: () => panel.value === "runs", set: (isOpen) => { panel.value = isOpen ? "runs" : null; } });
const toggle = (name: "runs" | "compare" | "comments") => { panel.value = panel.value === name ? null : name; };
const runId = ref<string | null>(null);
const isStarting = ref(false);
/** The run that is executing. It changes only when there is a list, so a request that fails doesn't unlock the editor. */
const running = ref<string | null>(null);
/** From Run until the end of the run, so the results belong to what is on the canvas. */
// @lat: [[runs#Runs#Locked editor]]
const isRunning = computed(() => isStarting.value || running.value !== null);
const isLocked = computed(() => !isEditable || isRunning.value);

const showResults = (run: string) => show(run).catch((e) => toast.add({ title: "Couldn't show the results", description: errorText(e), color: "error" }));

// Opening a definition shows the results of its last run, if nothing changed since.
const stop = watch(runs, (list) => {
  if (!list) return;
  nextTick(() => stop());
  const last = list[0];
  runId.value ??= last?.id ?? null;
  if (last?.status === "succeeded" && last.revision === revision.value) showResults(last.id);
}, { immediate: true });

watch(runs, (list) => {
  if (!list) return;
  const before = running.value;
  running.value = list.find((run) => run.status === "running")?.id ?? null;
  if (before && before !== running.value && list.find((run) => run.id === before)?.status === "succeeded") showResults(before);
}, { immediate: true });
// For the runs of today, and a step that needs a successful one.
watch(running, () => {
  refreshToday();
  if (stepId) refreshStep();
  if (match.value) refreshResults();
});
watch(revision, () => { results.value = null; });
// The panel says at once when a run ends. This is for when it is closed, shows another run or loses its connection.
watch(running, (run, _, onCleanup) => {
  if (!run) return;
  const timer = setInterval(() => refreshRuns(), POLL_MS);
  onCleanup(() => clearInterval(timer));
}, { immediate: true });

async function run() {
  if (isLocked.value || isOutOfRuns.value) return;
  isStarting.value = true;
  try {
    if (!(await definition.flush())) return;
    running.value = runId.value = (await $fetch<{ id: string }>(`/api/definitions/${id}/run`, { method: "POST" })).id;
    isPanelOpen.value = true;
    await refreshRuns();
  } catch (e) {
    toast.add({ title: "Couldn't start the run", description: errorText(e), color: "error" });
    refreshToday();
  } finally {
    isStarting.value = false;
  }
}
function showRun() {
  runId.value = running.value;
  isPanelOpen.value = true;
}

// ---- Others ----------------------------------------------------------------------------------------------------
// The student and who teaches the course can have work on a step open together, and comment on it.
const live = stepId ? useLive({ definitionId: id, learner, revision: () => (isEditable ? null : revision.value), onScript: definition.follow, onRun: followRun }) : null;
/** The student started a run, or it ended. The instructor gets to see that one. */
async function followRun() {
  const before = running.value;
  await refreshRuns();
  const last = runs.value?.[0];
  if (isEditable || !last) return;
  runId.value = last.id;
  // One that was seen running shows its results by itself.
  if (last.status === "succeeded" && last.id !== before) showResults(last.id);
}
/** Outlined on the canvas: the nodes with an open comment, or the differences while the comparison is open. */
// @lat: [[live#Live sessions#On the canvas]]
const highlights = computed<NodeHighlight[]>(() => {
  if (panel.value === "compare") return differences.value;
  const nodeIds = new Set(live?.threads.value.flatMap((thread) => (thread.resolvedAt ? [] : thread.nodeIds)));
  return [...nodeIds].filter((nodeId) => document.value.nodes[nodeId]).map((nodeId) => ({ nodeId, tone: "warning" }));
});
const nodeName = (node: string) => {
  const found = document.value.nodes[node];
  return found ? (templates.value?.find((template) => template.guid === found.templateId)?.name ?? "Node") : null;
};

// ---- Leaving ---------------------------------------------------------------------------------------------------
onBeforeRouteLeave(async () => (await definition.flush()) || window.confirm("Your last changes aren't saved. Leave anyway?"));
const reload = () => window.location.reload();

function download() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(document.value, null, 2)], { type: "application/json" }));
  Object.assign(window.document.createElement("a"), { href: url, download: `${name.value}.json` }).click();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <div class="flex h-full flex-col">
    <header class="flex flex-wrap items-center gap-2 border-b-2 border-(--outline) bg-default px-3 py-2">
      <UButton v-if="step" :to="`/courses/${step.courseId}`" icon="i-lucide-arrow-left" color="neutral" variant="ghost" :aria-label="`Back to ${step.course}`" />
      <UButton v-else-if="editedStep" :to="editedStep" label="Step" icon="i-lucide-arrow-left" color="neutral" variant="ghost" aria-label="Back to the step" />
      <UButton v-else to="/definitions" icon="i-lucide-arrow-left" color="neutral" variant="ghost" aria-label="Back to definitions" />
      <UButton v-if="step" label="Step" icon="i-lucide-book-open" color="neutral" variant="ghost" active-variant="soft" :active="isStepOpen" :aria-expanded="isStepOpen" @click="isStepOpen = !isStepOpen" />
      <p v-if="!isEditable" class="min-w-0 truncate"><span class="font-semibold text-highlighted">{{ name }}</span> by {{ learner ?? "a student" }}</p>
      <UInput v-else :model-value="name" variant="ghost" class="w-56" :ui="{ base: 'font-semibold text-highlighted text-base' }" aria-label="Name" maxlength="200" :disabled="isLocked" @change="definition.rename(($event.target as HTMLInputElement).value)" />
      <span v-if="isEditable" class="w-16 text-sm" :class="state === 'conflict' || state === 'error' ? 'text-error' : 'text-muted'" role="status">{{ saveLabel }}</span>
      <div class="ml-auto flex flex-wrap items-center gap-2">
        <USelect v-if="!stepId" v-model="workspaceId" icon="i-lucide-blocks" class="w-56" aria-label="Workspace" :disabled="isLocked" :items="workspaces?.map((workspace) => ({ label: workspace.name, value: workspace.id })) ?? []" />
        <RingStat v-if="match" :value="isEquivalent ? match.total : match.placed" :max="match.total" label="Like the finished version" :text="isEquivalent ? 'Same' : `${match.placed}/${match.total}`" color="success">
          <p v-if="isEquivalent">Every output is worked out in the same way as in the finished version.</p>
          <dl v-else class="grid grid-cols-[1fr_auto] gap-x-4 tabular-nums">
            <template v-for="{ label, placed, total } in matchParts" :key="label"><dt>{{ label }}</dt><dd>{{ placed }} of {{ total }}</dd></template>
          </dl>
          <p v-if="results" class="font-medium text-highlighted">Last run: {{ results.same }} of {{ results.total }} {{ results.total === 1 ? "result" : "results" }} the same<template v-if="results.unclear">, {{ results.unclear }} can't be compared</template>.</p>
          <p v-if="!isEquivalent">{{ isEditable ? "Your script" : "A script" }} can differ and still be right. Extras and positions don't count.</p>
        </RingStat>
        <UButton v-if="canCompare" label="Compare" icon="i-lucide-git-compare" color="neutral" variant="ghost" active-variant="soft" :active="panel === 'compare'" :aria-expanded="panel === 'compare'" @click="toggle('compare')" />
        <UTooltip v-if="isEditable && step?.instructions.length" text="Instructions"><UButton icon="i-lucide-mouse-pointer-click" color="neutral" variant="ghost" active-variant="soft" :active="areInstructionsOpen" aria-label="Instructions" :aria-expanded="areInstructionsOpen" @click="toggleInstructions" /></UTooltip>
        <UTooltip v-if="isEditable" text="Arrange all, or the nodes you select"><UButton icon="i-lucide-workflow" color="neutral" variant="ghost" aria-label="Arrange nodes" :disabled="isLocked || !templates" @click="arrange" /></UTooltip>
        <UTooltip text="Download as a NodePen file"><UButton icon="i-lucide-download" color="neutral" variant="ghost" aria-label="Download as a NodePen file" @click="download" /></UTooltip>
        <UTooltip v-if="live" text="Comments"><UButton icon="i-lucide-message-square" :label="live.openCount.value ? String(live.openCount.value) : undefined" color="neutral" variant="ghost" active-variant="soft" :active="panel === 'comments'" :aria-label="`Comments, ${live.openCount.value} open`" :aria-expanded="panel === 'comments'" @click="toggle('comments')" /></UTooltip>
        <UTooltip text="Runs and results"><UButton icon="i-lucide-panel-right" color="neutral" variant="ghost" active-variant="soft" :active="isPanelOpen" aria-label="Runs and results" :aria-expanded="isPanelOpen" @click="isPanelOpen = !isPanelOpen" /></UTooltip>
        <UButton v-if="isEditable" label="Run" icon="i-lucide-play" :loading="isRunning" :disabled="isOutOfRuns && !isRunning" class="mb-1" @click="run" />
      </div>
    </header>

    <UAlert
      v-if="state === 'conflict' || state === 'error'"
      color="error"
      variant="subtle"
      class="rounded-none"
      :title="state === 'conflict' ? 'This definition was changed in another tab' : 'Your changes aren\'t saved'"
      :description="state === 'conflict' ? 'Download your version to keep it, then reload to get the other one.' : error"
      :actions="state === 'conflict'
        ? [{ label: 'Download mine', color: 'neutral', variant: 'outline', onClick: download }, { label: 'Reload', color: 'neutral', variant: 'outline', onClick: reload }]
        : [{ label: 'Try again', color: 'neutral', variant: 'outline', onClick: () => { definition.flush() } }]"
    />
    <UAlert
      v-if="unknownNodes"
      color="warning"
      variant="subtle"
      class="rounded-none"
      icon="i-lucide-triangle-alert"
      :description="`${unknownNodes} ${unknownNodes === 1 ? 'node is' : 'nodes are'} not in this ${stepId ? 'step' : 'workspace'}. A run leaves ${unknownNodes === 1 ? 'it' : 'them'} out.`"
    />

    <div class="relative flex min-h-0 flex-1">
      <aside v-if="step && isStepOpen" class="w-96 shrink-0 overflow-y-auto border-r-2 border-(--outline) bg-default p-5 max-md:absolute max-md:inset-0 max-md:z-10 max-md:w-full" aria-label="Step">
        <StepText :step="step" :can-start-over="isEditable && !isRunning" @start-over="startOver" @changed="refreshStep()" />
      </aside>
      <!-- NodePen has one store per page, so there can only be one editor here. See lat.md/editors.md. -->
      <div v-if="templates" class="relative min-w-0 flex-1">
        <NodePenEditor
          :document="(document as unknown as Document)"
          :templates="(templates as unknown as EditorTemplate[])"
          :solution="(solution as unknown as DocumentSolutionData | null)"
          :panels="['info', 'controls', 'library', 'people']"
          :presence="live?.presence.value"
          :editable="!isLocked"
          :highlights="highlights"
          @update:document="isEditable && definition.change($event as unknown as NodePenDocument)"
          @undo="isEditable && definition.undo()"
          @redo="isEditable && definition.redo()"
          @run="run"
          @activity="live?.onActivity($event)"
          @edit-script="toast.add({ title: 'There is no script editor yet', description: 'Scripts can be run, but their code can only be changed in the NodePen file.' })"
        >
          <template #overlay>
            <!-- Any number of components can be here. They are over the canvas, and only they react to the pointer. -->
            <CommentMarkers v-if="live" :live="live" :node-name="nodeName" :can-start="!isEditable" />
            <NodePenInstructions
              v-if="step && areInstructionsOpen && !isLocked"
              :instructions="step.instructions"
              :initial-node-ids="step.startNodeIds"
              :start-at="instructionIndex"
              @progress="instructionIndex = $event"
              @close="areInstructionsOpen = false"
            />
          </template>
        </NodePenEditor>
        <div v-if="isRunning || !isEditable" class="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border-2 border-(--outline) bg-default px-4 py-1.5 text-sm" role="status">
          <UIcon name="i-lucide-lock" class="size-4" /> {{ isEditable ? "Locked while it runs" : live && !live.isConnected.value ? "Not up to date. Connecting again" : "You can look, but not change it" }}
          <UButton v-if="running && !isPanelOpen" label="Show run" size="xs" color="neutral" variant="link" class="p-0" @click="showRun" />
        </div>
      </div>
      <div v-else class="flex-1" />
      <aside v-if="live && panel === 'comments'" class="w-96 shrink-0 overflow-y-auto border-l-2 border-(--outline) bg-default p-4 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10" aria-label="Comments">
        <CommentsPanel :live="live" :node-name="nodeName" @close="panel = null" @show="findNodes" />
      </aside>
      <aside v-if="panel === 'compare' && canCompare" class="w-96 shrink-0 space-y-4 overflow-y-auto border-l-2 border-(--outline) bg-default p-4 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10" aria-label="Compared with the finished version">
        <ScriptDifferences :definition-id="id" :solution-id="step!.setup?.solutionId ?? null" :revision="revision" :run-id="running" @find="findNodes([$event])" @highlight="differences = $event" @close="panel = null" />
      </aside>
      <aside v-if="isPanelOpen" class="w-96 shrink-0 space-y-4 overflow-y-auto border-l-2 border-(--outline) bg-default p-4 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10" aria-label="Runs and results">
        <div class="flex items-center gap-2">
          <USelect
            v-if="runs?.length"
            :model-value="runId ?? undefined"
            class="flex-1"
            aria-label="Run"
            :items="runs.map((run) => ({ label: `${statusBadge(run.status).label}, ${formatAgo(run.createdAt)}`, value: run.id }))"
            @update:model-value="(value) => { runId = value as string }"
          />
          <UTooltip v-if="!stepId" text="All runs, with their cost"><UButton :to="`/definitions/${id}/runs`" icon="i-lucide-table-2" color="neutral" variant="ghost" class="ml-auto" aria-label="All runs, with their cost" /></UTooltip>
          <UButton icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Close" @click="isPanelOpen = false" />
        </div>
        <RunDetails v-if="runId" :key="runId" :run-id="runId" @ended="refreshRuns()" />
        <p v-else class="text-sm text-muted">{{ isEditable ? "Press Run to solve this definition on Rhino Compute." : "This student hasn't run it yet." }}</p>
        <p v-if="skipped" class="text-sm text-muted">{{ skipped }} {{ skipped === 1 ? "object has" : "objects have" }} no 3D preview.</p>
      </aside>
    </div>
  </div>
</template>
