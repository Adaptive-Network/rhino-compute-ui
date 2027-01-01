<script setup lang="ts">
import { ConfirmDelete } from "#components";
import { type CourseItem, HOLDS, type Kind, moveItem, nudgeItem, pathTo, type Place, stepsIn } from "#shared/courses";

/** Where an instructor arranges chapters, lessons and steps: drag the handles, or use the arrow keys on them. */
// @lat: [[courses#Courses#Chapters, lessons and steps]]
const props = defineProps<{ courseId: string; tree: CourseItem[] }>();
const emit = defineEmits<{ changed: [] }>();
const toast = useToast();
const confirm = useOverlay().create(ConfirmDelete);
const root = useTemplateRef("root");

const tree = shallowRef(props.tree);
const collapsed = ref(new Set<string>());
const toggle = (id: string) => (collapsed.value.has(id) ? collapsed.value.delete(id) : collapsed.value.add(id));

type Row = { item: CourseItem; depth: number; number: string };
function rowsOf(items: CourseItem[]) {
  let lessons = 0;
  const walk = (list: CourseItem[], depth: number, prefix: string): Row[] => list.flatMap((item, i) => {
    const number = item.kind === "chapter" ? "" : item.kind === "lesson" ? `${++lessons}` : `${prefix}.${i + 1}`;
    const inside = walk(item.items, depth + 1, number);
    return [{ item, depth, number }, ...(collapsed.value.has(item.id) ? [] : inside)];
  });
  return walk(items, 0, "");
}
const rows = computed(() => rowsOf(tree.value));
const icons: Record<Kind, string> = { chapter: "i-lucide-library", lesson: "i-lucide-book-open", step: "i-lucide-footprints" };
/** The row at the end of everything in `id`, which is where a new item goes. */
const lastRowIn = (id: string) => rows.value.findLast((row) => pathTo(tree.value, row.item.id).some((item) => item.id === id))?.item.id;

// ---- Saving ------------------------------------------------------------------------------------------------
let isDirty = false;
let isSaving = false;
watch(() => props.tree, (value) => { if (!isDirty && !isSaving) tree.value = value; });
type Order = { id: string; items: Order[] };
const orderOf = (items: CourseItem[]): Order[] => items.map(({ id, items: inside }) => ({ id, items: orderOf(inside) }));
async function arrange(next: CourseItem[]) {
  if (JSON.stringify(orderOf(next)) === JSON.stringify(orderOf(tree.value))) return;
  tree.value = next;
  isDirty = true;
  if (isSaving) return;
  isSaving = true;
  try {
    while (isDirty) {
      isDirty = false;
      await $fetch(`/api/courses/${props.courseId}` as string, { method: "PUT", body: { order: orderOf(tree.value) } });
    }
  } catch (e) {
    isDirty = false;
    tree.value = props.tree;
    toast.add({ title: "Couldn't save the order", description: errorText(e), color: "error" });
  } finally {
    isSaving = false;
    emit("changed");
  }
}
async function send(action: () => Promise<unknown>) {
  try {
    await action();
    emit("changed");
    return true;
  } catch (e) {
    toast.add({ title: "That didn't work", description: errorText(e), color: "error" });
    return false;
  }
}

// ---- Dragging ----------------------------------------------------------------------------------------------
const START_PX = 4;
const EDGE_PX = 80;
const drag = ref<{ id: string; x: number; y: number; isMoving: boolean } | null>(null);
/** What the tree would be when dropped now, and the line that shows where. */
const target = shallowRef<{ tree: CourseItem[]; after: string | null; depth: number } | null>(null);
const isDragged = (id: string) => !!drag.value?.isMoving && pathTo(tree.value, id).some((item) => item.id === drag.value!.id);

function placeAt(x: number, y: number, kind: Kind): Place | null {
  const box = root.value!.getBoundingClientRect();
  if (y > box.bottom) return { at: "end" };
  // Sideways doesn't matter, so that a finger beside the list still finds the row.
  const element = document.elementFromPoint(Math.min(Math.max(x, box.left + 8), box.right - 8), y)?.closest<HTMLElement>("[data-row]");
  const id = element?.dataset.row;
  const row = rows.value.find((item) => item.item.id === id);
  if (!element || !id || !row) return null;
  const { top, height } = element.getBoundingClientRect();
  const part = (y - top) / height;
  if (HOLDS[row.item.kind].includes(kind)) return { at: part < 0.3 && kind !== "step" ? "before" : "inside", id };
  return { at: part < 0.5 ? "before" : "after", id };
}
function start(event: PointerEvent, id: string) {
  if (event.button) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag.value = { id, x: event.clientX, y: event.clientY, isMoving: false };
}
function move(event: PointerEvent) {
  const dragged = drag.value;
  if (!dragged) return;
  if (!dragged.isMoving && Math.hypot(event.clientX - dragged.x, event.clientY - dragged.y) < START_PX) return;
  dragged.isMoving = true;
  if (event.clientY < EDGE_PX) window.scrollBy(0, -12);
  else if (event.clientY > window.innerHeight - EDGE_PX) window.scrollBy(0, 12);
  const place = placeAt(event.clientX, event.clientY, pathTo(tree.value, dragged.id).at(-1)!.kind);
  const next = place ? moveItem(tree.value, dragged.id, place) : tree.value;
  if (next === tree.value) { target.value = null; return; }
  const after = rowsOf(next);
  const index = after.findIndex((row) => row.item.id === dragged.id);
  target.value = { tree: next, after: after[index - 1]?.item.id ?? null, depth: pathTo(next, dragged.id).length - 1 };
}
function drop() {
  const next = target.value?.tree;
  cancel();
  if (next) arrange(next);
}
function cancel() {
  drag.value = null;
  target.value = null;
}

// ---- Keyboard ----------------------------------------------------------------------------------------------
const said = ref("");
async function nudge(event: KeyboardEvent, id: string) {
  if (event.key === "Escape") return cancel();
  const by = ({ ArrowUp: -1, ArrowDown: 1 } as const)[event.key];
  if (!by) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  const next = nudgeItem(tree.value, id, by);
  if (next === tree.value) return;
  arrange(next);
  const path = pathTo(next, id);
  const siblings = path.at(-2)?.items ?? next;
  path.slice(0, -1).forEach((item) => collapsed.value.delete(item.id));
  said.value = `${path.at(-1)!.title}: ${siblings.indexOf(path.at(-1)!) + 1} of ${siblings.length} in ${path.at(-2)?.title ?? "the course"}`;
  // Moving its row in the page takes the focus away.
  await nextTick();
  handle.focus();
}

// ---- Adding, renaming, deleting ----------------------------------------------------------------------------
const adding = ref<{ kind: Kind; parentId?: string } | null>(null);
const newTitle = ref("");
const isBusy = ref(false);
function add(kind: Kind, parentId?: string) {
  newTitle.value = "";
  adding.value = { kind, parentId };
  if (parentId) collapsed.value.delete(parentId);
}
/** Stays open, because a course is often written down in one go. */
async function saveNew() {
  const title = newTitle.value.trim();
  if (!title || isBusy.value) return;
  isBusy.value = true;
  if (await send(() => $fetch(`/api/courses/${props.courseId}/items` as string, { method: "POST", body: { ...adding.value, title } }))) newTitle.value = "";
  isBusy.value = false;
}
const renaming = ref<{ id: string; title: string } | null>(null);
async function rename() {
  const { id, title } = renaming.value ?? {};
  renaming.value = null;
  if (!id || !title?.trim() || title.trim() === pathTo(tree.value, id).at(-1)?.title) return;
  await send(() => $fetch(`/api/courses/${props.courseId}/items/${id}` as string, { method: "PUT", body: { title } }));
}
async function remove(item: CourseItem) {
  const steps = item.kind === "lesson" ? stepsIn([item]).length : 0;
  const description = item.kind === "step" ? "The work of students on it goes too. This can't be undone." : `${steps ? `Its ${formatSteps(steps)} and the work of students go` : "It goes"} for good. This can't be undone.`;
  if (item.kind !== "chapter" && !(await confirm.open({ name: item.title, description }).result)) return;
  await send(() => $fetch(`/api/courses/${props.courseId}/items/${item.id}` as string, { method: "DELETE" }));
}
const menuOf = (item: CourseItem) => [
  { label: "Rename", icon: "i-lucide-pencil", onSelect: () => { renaming.value = { id: item.id, title: item.title }; } },
  item.kind === "chapter"
    ? { label: "Remove, keep its lessons", icon: "i-lucide-folder-minus", onSelect: () => { remove(item); } }
    : { label: "Delete", icon: "i-lucide-trash-2", color: "error" as const, onSelect: () => { remove(item); } },
];
const indent = (depth: number) => ({ paddingLeft: `${depth * 1.5 + 0.5}rem` });
/** The menu would take the focus back from the field for the new title, which ends renaming. */
const keepFocus = (event: Event) => { if (renaming.value) event.preventDefault(); };
/** Renaming and adding start with typing. */
const vFocus = { mounted: (element: HTMLElement) => { setTimeout(() => element.querySelector("input")?.select(), 50); } };
</script>

<template>
  <div class="space-y-4">
    <ul v-if="rows.length || adding" ref="root" class="node-card relative py-1 select-none" aria-label="Chapters, lessons and steps">
      <li v-if="target && target.after === null" class="pointer-events-none absolute inset-x-2 top-0 h-0.5 bg-primary" aria-hidden="true" />
      <template v-for="{ item, depth, number } in rows" :key="item.id">
        <li :data-row="item.id" class="relative flex min-h-11 items-center gap-1 pr-2" :class="[isDragged(item.id) ? 'opacity-40' : 'hover:bg-muted', item.kind === 'chapter' && 'not-first:border-t border-default']" :style="indent(depth)">
          <button
            type="button"
            class="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-dimmed hover:text-default active:cursor-grabbing"
            :aria-label="`Move ${item.title}. Use the up and down arrow keys.`"
            @pointerdown="start($event, item.id)"
            @pointermove="move"
            @pointerup="drop"
            @pointercancel="cancel"
            @keydown="nudge($event, item.id)"
          ><UIcon name="i-lucide-grip-vertical" class="size-4" /></button>
          <UButton v-if="item.kind !== 'step'" :icon="collapsed.has(item.id) ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" size="sm" color="neutral" variant="ghost" :aria-label="`${collapsed.has(item.id) ? 'Show' : 'Hide'} what is in ${item.title}`" :aria-expanded="!collapsed.has(item.id)" @click="toggle(item.id)" />
          <UIcon :name="item.kind === 'step' && item.hasEditor ? 'i-lucide-workflow' : icons[item.kind]" class="size-4 shrink-0 text-muted" />
          <form v-if="renaming?.id === item.id" v-focus class="flex min-w-0 flex-1" @submit.prevent="rename">
            <UInput v-model="renaming.title" size="sm" class="w-full" maxlength="200" :aria-label="`New title of ${item.title}`" @blur="rename" @keydown.esc="renaming = null" />
          </form>
          <p v-else class="flex min-w-0 flex-1 items-baseline gap-2 px-1">
            <span v-if="number" class="shrink-0 text-sm text-muted tabular-nums">{{ number }}</span>
            <NuxtLink v-if="item.kind === 'step'" :to="`/steps/${item.id}/edit`" class="truncate text-highlighted hover:underline">{{ item.title }}</NuxtLink>
            <span v-else class="truncate text-highlighted" :class="item.kind === 'chapter' ? 'font-semibold' : 'font-medium'">{{ item.title }}</span>
            <span v-if="collapsed.has(item.id)" class="shrink-0 text-sm text-muted">{{ formatSteps(stepsIn([item]).length) }}</span>
          </p>
          <UTooltip v-if="item.kind !== 'step'" :text="item.kind === 'chapter' ? 'Add a lesson' : 'Add a step'">
            <UButton icon="i-lucide-plus" size="sm" color="neutral" variant="ghost" :aria-label="`Add a ${item.kind === 'chapter' ? 'lesson' : 'step'} to ${item.title}`" @click="add(item.kind === 'chapter' ? 'lesson' : 'step', item.id)" />
          </UTooltip>
          <UDropdownMenu :items="menuOf(item)" :content="{ align: 'end', onCloseAutoFocus: keepFocus }"><UButton icon="i-lucide-ellipsis" size="sm" color="neutral" variant="ghost" :aria-label="`More for ${item.title}`" /></UDropdownMenu>
          <span v-if="target && target.after === item.id" class="pointer-events-none absolute right-2 -bottom-px z-1 h-0.5 bg-primary" :style="{ left: `${target.depth * 1.5 + 0.5}rem` }" aria-hidden="true" />
        </li>
        <li v-if="adding?.parentId && lastRowIn(adding.parentId) === item.id" class="py-1 pr-2" :style="indent(depth + (item.id === adding.parentId ? 1 : adding.kind === 'step' ? 0 : pathTo(tree, adding.parentId).length - depth))">
          <form v-focus class="flex gap-2 pl-9" @submit.prevent="saveNew">
            <UInput v-model="newTitle" size="sm" class="w-full max-w-sm" maxlength="200" :placeholder="`Title of the ${adding.kind}`" :aria-label="`Title of the new ${adding.kind}`" @keydown.esc="adding = null" />
            <UButton type="submit" size="sm" label="Add" color="neutral" variant="outline" :loading="isBusy" :disabled="!newTitle.trim()" />
            <UButton size="sm" icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Stop adding" @click="adding = null" />
          </form>
        </li>
      </template>
      <li v-if="adding && !adding.parentId" class="px-2 py-1">
        <form v-focus class="flex gap-2" @submit.prevent="saveNew">
          <UInput v-model="newTitle" size="sm" class="w-full max-w-sm" maxlength="200" :placeholder="`Title of the ${adding.kind}`" :aria-label="`Title of the new ${adding.kind}`" @keydown.esc="adding = null" />
          <UButton type="submit" size="sm" label="Add" color="neutral" variant="outline" :loading="isBusy" :disabled="!newTitle.trim()" />
          <UButton size="sm" icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Stop adding" @click="adding = null" />
        </form>
      </li>
    </ul>
    <p v-else class="node-card px-6 py-10 text-center text-muted">Start with a chapter, or with a lesson if the course is short. Students work in the steps of a lesson.</p>
    <p class="sr-only" role="status">{{ said }}</p>
    <div class="flex gap-2">
      <UButton label="Add chapter" icon="i-lucide-library" color="neutral" variant="outline" @click="add('chapter')" />
      <UButton label="Add lesson" icon="i-lucide-book-open" color="neutral" variant="outline" @click="add('lesson')" />
    </div>
  </div>
</template>
