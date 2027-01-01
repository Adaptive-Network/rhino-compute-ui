<script setup lang="ts">
import { findInstructionNodes, getInstructionNodes, getInstructionsBetween, getInstructionText, store } from "@adaptive-network/nodepen-core";
import type { AddMethod, Document, Instruction, NodeTemplate } from "@adaptive-network/nodepen-core";
import { MAX_INSTRUCTIONS } from "#shared/courses";
import { followInstructions, isPossible, recordInstructions, removeInstruction } from "#shared/instructions";

/** Where an instructor makes the instructions of a step, by doing them in the editor. */
const HISTORY = 100;
const id = useRoute().params.id as string;
const toast = useToast();
const mode = useColorMode();
const fail = (e: unknown): never => { throw createError({ statusCode: (e as { status?: number }).status ?? 500, statusMessage: errorText(e), fatal: true }); };

const step = await $fetch(`/api/steps/${id}`).catch(fail);
if (!step.setup) throw createError({ statusCode: 404, statusMessage: "Step not found", fatal: true });
if (!step.hasEditor) throw createError({ statusCode: 409, statusMessage: "Choose a starting definition for this step first", fatal: true });
const [start, templates] = await Promise.all([
  $fetch<Document>(`/api/steps/${id}/document` as string),
  $fetch<NodeTemplate[]>(`/api/steps/${id}/templates?all` as string),
]).catch(fail);
const byId = Object.fromEntries(templates.map((template) => [template.guid, template]));
usePage(() => ({ title: `Instructions for ${step.title}`, isFull: true, courseId: step.courseId, parent: { label: "Edit step", to: `/steps/${id}/edit` } }));
useHead({ htmlAttrs: { class: () => (mode.value === "dark" ? "np-theme-dark" : undefined) } });

// ---- The list and the script that it leads to ----------------------------------------------------------------
// They always change together, so undo brings both back.
type Work = { list: Instruction[]; document: Document };
const work = shallowRef<Work>({ list: step.instructions, document: followInstructions(start, step.instructions, templates) });
const list = computed(() => work.value.list);
let past: Work[] = [];
let future: Work[] = [];
function change(next: Work) {
  past = [...past.slice(1 - HISTORY), work.value];
  future = [];
  work.value = next;
}
function go(from: Work[], to: Work[]) {
  const next = from.pop();
  if (!next) return;
  to.push(work.value);
  work.value = next;
}
const undo = () => go(past, future);
const redo = () => go(future, past);

/** The nodes that the instructor added with a double click. Students are shown the same way. */
const searched = new Set<string>();
const onNodeAdded = ({ nodeInstanceId, via }: { nodeInstanceId: string; via: AddMethod }) => { if (via === "search") searched.add(nodeInstanceId); };
const record = (document: Document) => change({ document, list: recordInstructions(list.value, work.value.document, document, searched) });
const WAYS = [{ label: "Drag it from the sidebar", value: "library" }, { label: "Double-click the canvas", value: "search" }] satisfies { label: string; value: AddMethod }[];
const setVia = (index: number, via: AddMethod) => change({ ...work.value, list: list.value.with(index, { ...list.value[index]!, via } as Instruction) });
/** After a change in the list itself, the script follows. */
const setList = (next: Instruction[]) => change({ list: next, document: followInstructions(start, next, templates, work.value.document) });
const move = (index: number, by: -1 | 1) => setList(list.value.toSpliced(index, 1).toSpliced(index + by, 0, list.value[index]!));
function describe(index: number, text: string) {
  const { text: _, ...item } = list.value[index]!;
  change({ ...work.value, list: list.value.with(index, text.trim() ? { ...item, text: text.trim() } : item) });
}

const found = computed(() => findInstructionNodes(list.value, work.value.document.nodes, Object.keys(start.nodes)));
const textOf = ({ text: _, ...item }: Instruction) => getInstructionText(item as Instruction, found.value, byId);
const icons: Record<Instruction["type"], string> = { add: "i-lucide-square-plus", click: "i-lucide-mouse-pointer-click", connect: "i-lucide-spline" };
/** Selects what an instruction is about, because two components can have the same name. */
const show = (item: Instruction) => store.getState().dispatch.selectNodes((item.type === "add" ? [item.node] : getInstructionNodes(item)).map((node) => node.id), "set");

// ---- Clicks ----------------------------------------------------------------------------------------------------
// The instructor presses nodes all the time while they work, so only the press after "Add a click" counts.
const isPicking = ref(false);
function pick(event: PointerEvent) {
  if (!isPicking.value || event.button !== 0 || !(event.target instanceof Element)) return;
  const node = work.value.document.nodes[event.target.closest("[data-node-id]")?.getAttribute("data-node-id") ?? ""];
  if (!node) return;
  // So that it doesn't start a drag or a wire.
  event.stopPropagation();
  const element = event.target.closest("[data-port-id]");
  const direction = element?.getAttribute("data-direction") as "input" | "output" | undefined;
  const index = direction && node[`${direction}s`][element!.getAttribute("data-port-id")!];
  change({ ...work.value, list: [...list.value, {
    id: crypto.randomUUID(), type: "click", node: { id: node.instanceId, templateId: node.templateId },
    ...(direction && index !== undefined && { port: { direction, index } }),
  }] });
  isPicking.value = false;
}
function onKey(event: KeyboardEvent) {
  if (event.key === "Escape") isPicking.value = false;
}
onMounted(() => window.addEventListener("keydown", onKey));
onScopeDispose(() => window.removeEventListener("keydown", onKey));

// ---- From the finished version ---------------------------------------------------------------------------------
const isFilling = ref(false);
async function fill() {
  isFilling.value = true;
  try {
    const { document } = await $fetch<{ document: Document }>(`/api/definitions/${step.setup!.solutionId}` as string);
    const next = getInstructionsBetween(start, document);
    if (next.length) setList(next);
    else toast.add({ title: "Nothing to show", description: "The finished version has no components or wires that the starting definition doesn't have." });
  } catch (e) {
    toast.add({ title: "Couldn't read the finished version", description: errorText(e), color: "error" });
  } finally {
    isFilling.value = false;
  }
}

// ---- Trying it -------------------------------------------------------------------------------------------------
/** A copy of the starting definition to try the instructions on, as a student would. */
const trial = shallowRef<Document | null>(null);
function toggleTrial() {
  isPicking.value = false;
  trial.value = trial.value ? null : { ...start };
}
const document = computed(() => trial.value ?? work.value.document);
const onDocument = (next: Document) => (trial.value ? (trial.value = next) : record(next));

// ---- Saving ----------------------------------------------------------------------------------------------------
const saved = shallowRef(step.instructions);
const isChanged = computed(() => JSON.stringify(list.value) !== JSON.stringify(saved.value));
const isBusy = ref(false);
async function save() {
  isBusy.value = true;
  const instructions = list.value;
  try {
    await $fetch(`/api/steps/${id}`, { method: "PUT", body: { instructions } });
    saved.value = instructions;
    toast.add({ title: "Instructions saved", color: "success" });
  } catch (e) {
    toast.add({ title: "Couldn't save the instructions", description: errorText(e), color: "error" });
  } finally {
    isBusy.value = false;
  }
}
onBeforeRouteLeave(() => !isChanged.value || window.confirm("Your changes to these instructions aren't saved. Leave anyway?"));
</script>

<template>
  <div class="flex h-full flex-col">
    <header class="flex flex-wrap items-center gap-2 border-b-2 border-(--outline) bg-default px-3 py-2">
      <UButton :to="`/steps/${id}/edit`" icon="i-lucide-arrow-left" color="neutral" variant="ghost" aria-label="Back to the step" />
      <h1 class="min-w-0 truncate font-semibold text-highlighted">Instructions for {{ step.title }}</h1>
      <div class="ml-auto flex gap-2">
        <UButton :label="trial ? 'Stop trying' : 'Try them'" :icon="trial ? 'i-lucide-square' : 'i-lucide-play'" color="neutral" variant="outline" :disabled="!list.length" @click="toggleTrial" />
        <UButton label="Save" :disabled="!isChanged || list.length > MAX_INSTRUCTIONS" :loading="isBusy" class="mb-1" @click="save" />
      </div>
    </header>
    <div class="flex min-h-0 flex-1 max-md:flex-col">
      <aside class="flex w-96 shrink-0 flex-col gap-4 overflow-y-auto border-r-2 border-(--outline) bg-default p-4 max-md:max-h-1/2 max-md:w-full max-md:border-r-0 max-md:border-b-2" aria-label="Instructions">
        <p class="text-sm text-muted">Do in the editor what students should do. Each component that you add and each wire that you draw becomes an instruction. Your starting definition doesn't change.</p>
        <div class="flex flex-wrap gap-2">
          <UButton :label="isPicking ? 'Press an output, an input or a component' : 'Add a click'" icon="i-lucide-mouse-pointer-click" color="neutral" :variant="isPicking ? 'soft' : 'outline'" size="sm" :disabled="!!trial" :aria-pressed="isPicking" @click="isPicking = !isPicking" />
          <UButton v-if="step.setup?.solutionId && !list.length" label="Fill in from the finished version" icon="i-lucide-wand-sparkles" color="neutral" variant="outline" size="sm" :loading="isFilling" :disabled="!!trial" @click="fill" />
        </div>
        <p v-if="list.length > MAX_INSTRUCTIONS" class="text-sm text-error">A step can have at most {{ MAX_INSTRUCTIONS }} instructions.</p>
        <ol v-if="list.length" class="space-y-2">
          <li v-for="(item, index) in list" :key="item.id" class="node-card space-y-2 p-3" @pointerenter="!trial && show(item)" @focusin="!trial && show(item)">
            <div class="flex items-start gap-2">
              <UIcon :name="icons[item.type]" class="mt-0.5 size-4 shrink-0" />
              <p class="min-w-0 flex-1 text-sm"><span class="text-muted">{{ index + 1 }}.</span> {{ textOf(item) }}</p>
              <div class="-mt-1 -mr-1 flex">
                <UButton icon="i-lucide-arrow-up" color="neutral" variant="ghost" size="xs" :aria-label="`Move instruction ${index + 1} up`" :disabled="!!trial || index === 0" @click="move(index, -1)" />
                <UButton icon="i-lucide-arrow-down" color="neutral" variant="ghost" size="xs" :aria-label="`Move instruction ${index + 1} down`" :disabled="!!trial || index === list.length - 1" @click="move(index, 1)" />
                <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" size="xs" :aria-label="`Delete instruction ${index + 1}`" :disabled="!!trial" @click="setList(removeInstruction(list, item.id))" />
              </div>
            </div>
            <USelect v-if="item.type === 'add'" :model-value="item.via ?? 'library'" :items="WAYS" size="sm" class="w-full" :aria-label="`How to add the component in instruction ${index + 1}`" :disabled="!!trial" @update:model-value="setVia(index, $event as AddMethod)" />
            <UInput :model-value="item.text ?? ''" placeholder="Your own words (optional)" size="sm" class="w-full" maxlength="500" :aria-label="`Your own words for instruction ${index + 1}`" :disabled="!!trial" @change="describe(index, ($event.target as HTMLInputElement).value)" />
            <p v-if="!isPossible(list, index, start)" class="text-sm text-warning">{{ getInstructionNodes(item).every((node) => start.nodes[node.id] || list.some((other) => other.type === "add" && other.node.id === node.id)) ? "This comes before its component is added. Move it down." : "Its component isn't in the starting definition any more." }}</p>
          </li>
        </ol>
        <p v-else class="text-sm text-muted">No instructions yet.</p>
      </aside>
      <div class="relative min-h-0 min-w-0 flex-1" :class="{ 'cursor-crosshair': isPicking }" @pointerdown.capture="pick">
        <NodePenEditor :document="document" :templates="templates" :panels="['library']" :model-view="false" @node-added="onNodeAdded" @update:document="onDocument" @undo="trial || undo()" @redo="trial || redo()">
          <template #overlay>
            <NodePenInstructions v-if="trial" :instructions="list" :initial-node-ids="Object.keys(start.nodes)" :start-at="0" @close="toggleTrial" />
          </template>
        </NodePenEditor>
      </div>
    </div>
  </div>
</template>
