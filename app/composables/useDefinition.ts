import type { NodePenDocument } from "#shared/nodepen";

const SAVE_DELAY = 800;
const HISTORY = 100;

type Changes = { name?: string; document?: NodePenDocument; workspaceId?: string };

/** How many of the components of a finished step are there. Only for work on a step that has a finished version. */
type Components = { placed: number; total: number } | null;
type Loaded = Required<Changes> & { id: string; revision: number; components: Components };

/** One open definition: its document, undo history and autosave. */
// @lat: [[editors#Editors#History]]
export function useDefinition(loaded: Loaded) {
  const { id } = loaded;
  const document = shallowRef(loaded.document);
  const name = ref(loaded.name);
  const workspaceId = ref(loaded.workspaceId);
  const revision = ref(loaded.revision);
  const components = ref(loaded.components);

  // ---- Saving: one request at a time, with whatever changed since the last one -----------------------
  const state = ref<"saved" | "saving" | "unsaved" | "conflict" | "error">("saved");
  const error = ref("");
  let pending: Changes = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | null = null;

  const queue = (changes: Changes) => {
    pending = { ...pending, ...changes };
    if (state.value === "conflict") return;
    state.value = "unsaved";
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  };

  async function send() {
    while (Object.keys(pending).length && state.value !== "conflict") {
      const changes = pending;
      pending = {};
      state.value = "saving";
      try {
        const saved = await $fetch<{ revision: number; components?: Components }>(`/api/definitions/${id}` as string, { method: "PUT", body: { ...changes, revision: revision.value } });
        revision.value = saved.revision;
        if (saved.components !== undefined) components.value = saved.components;
        state.value = "saved";
      } catch (e) {
        pending = { ...changes, ...pending };
        error.value = errorText(e);
        state.value = (e as { status?: number }).status === 409 ? "conflict" : "error";
        return;
      }
    }
  }

  /** Saves now, and resolves to whether everything is saved. */
  async function flush() {
    clearTimeout(timer);
    // A save that is under way picks up new changes itself.
    await (saving ??= send().finally(() => (saving = null)));
    return state.value === "saved";
  }

  // ---- Editing ------------------------------------------------------------------------------------------
  let past: NodePenDocument[] = [];
  let future: NodePenDocument[] = [];

  function show(next: NodePenDocument) {
    document.value = next;
    if (next.meta.name && next.meta.name !== name.value) name.value = next.meta.name;
    queue({ document: next, name: name.value });
  }

  function change(next: NodePenDocument) {
    past = [...past.slice(1 - HISTORY), document.value];
    future = [];
    show(next);
  }
  function undo() {
    const previous = past.pop();
    if (!previous) return;
    future.push(document.value);
    show(previous);
  }
  function redo() {
    const next = future.pop();
    if (!next) return;
    past.push(document.value);
    show(next);
  }

  /** For someone who only looks: what the student saved meanwhile. */
  function follow(saved: { document: NodePenDocument; name: string; revision: number; components: Components }) {
    document.value = saved.document;
    name.value = saved.name;
    revision.value = saved.revision;
    components.value = saved.components;
  }

  const rename = (value: string) => value.trim() && change({ ...document.value, meta: { ...document.value.meta, name: value.trim() } });

  watch(workspaceId, (value) => queue({ workspaceId: value }));

  const warn = (event: BeforeUnloadEvent) => state.value !== "saved" && event.preventDefault();
  onMounted(() => window.addEventListener("beforeunload", warn));
  onScopeDispose(() => window.removeEventListener("beforeunload", warn));

  return { document, name, workspaceId, revision, components, state, error, change, undo, redo, rename, follow, flush };
}
