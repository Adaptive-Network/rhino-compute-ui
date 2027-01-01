import type { NodePenActivity } from "#imports";
import { ALONE_MS, type LiveAnswer, type LiveRequest, type Person, type ScriptComment, TOGETHER_MS, toThreads } from "#shared/live";

const COLORS = { learner: "#2f9e6e", instructor: "#7c5cd6" };
type Options = {
  definitionId: string;
  /** The revision on the page, or null when this user is the one who edits. */
  revision: () => number | null;
  /** How the student is called, for an instructor. */
  learner: string | null;
  onScript: (script: NonNullable<LiveAnswer["script"]>) => void;
  onRun: () => void;
};

/** Keeps a student's work the same for everyone who has it open: who is there, what they point at, the script and the comments. */
// @lat: [[live#Live sessions#Keeping up]]
export function useLive({ definitionId, revision, learner, onScript, onRun }: Options) {
  const people = ref<Person[]>([]);
  const comments = ref<ScriptComment[]>([]);
  const isConnected = ref(true);
  /** What this user has selected, which the others see and a new comment is about. */
  const selection = ref<string[]>([]);
  let cursor: LiveRequest["cursor"] = null;
  let version = "";
  let lastRun: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking: Promise<void> | null = null;
  let isOver = false;
  const url = `/api/definitions/${definitionId}/live` as string;

  async function ask() {
    try {
      const body: LiveRequest = { revision: revision(), comments: version, nodeIds: selection.value, cursor };
      const answer = await $fetch<LiveAnswer>(url, { method: "POST", body });
      if (isOver) return;
      isConnected.value = true;
      people.value = answer.people;
      if (answer.comments) ({ version, list: comments.value } = answer.comments);
      if (answer.script) onScript(answer.script);
      if (lastRun !== undefined && lastRun !== answer.lastRun) onRun();
      lastRun = answer.lastRun;
    } catch {
      // The next request tries again, so a short gap only shows as such.
      isConnected.value = false;
      people.value = [];
    }
  }
  /** One request at a time, and the next one sooner when someone else is there. */
  async function next() {
    clearTimeout(timer);
    await (asking ??= ask().finally(() => (asking = null)));
    clearTimeout(timer);
    if (!isOver && !document.hidden) timer = setTimeout(next, people.value.length || (revision() !== null && isConnected.value) ? TOGETHER_MS : ALONE_MS);
  }
  /** Right after a change of this user's own. */
  async function refresh() {
    await asking;
    await next();
  }

  const leave = () => $fetch(url, { method: "DELETE", keepalive: true }).catch(() => {});
  /** Nobody is looking at a hidden page, so it neither asks nor counts as being there. */
  function onVisibility() {
    if (!document.hidden) return void next();
    clearTimeout(timer);
    people.value = [];
    void Promise.resolve(asking).then(() => document.hidden && leave());
  }
  onMounted(() => {
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", leave);
    if (!document.hidden) next();
  });
  onBeforeUnmount(() => {
    isOver = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", leave);
    void Promise.resolve(asking).then(leave);
  });

  function onActivity(activity: NodePenActivity) {
    cursor = activity.cursor;
    if (activity.selection.join() !== selection.value.join()) selection.value = activity.selection;
  }

  const nameOf = (person: { isLearner: boolean }) => (person.isLearner ? learner ?? "The student" : "Instructor");
  /** In the form of NodePen, which draws the pointers and outlines what others selected. */
  const presence = computed(() => {
    const by = <T>(value: (person: Person) => T) => Object.fromEntries(people.value.map((person) => [person.id, value(person)]));
    return {
      sessionId: "me",
      sessions: by((person) => ({ userId: person.id, name: nameOf(person), color: person.isLearner ? COLORS.learner : COLORS.instructor, kind: "user" as const, status: "idle" as const })),
      cursors: by((person) => person.cursor),
      selection: by((person) => person.nodeIds),
    };
  });

  const threads = computed(() => toThreads(comments.value));
  const openCount = computed(() => threads.value.filter((thread) => !thread.resolvedAt).length);
  const comment = async (text: string, nodeIds: string[], parentId: string | null = null) => {
    await $fetch(`/api/definitions/${definitionId}/comments` as string, { method: "POST", body: { text, nodeIds, parentId } });
    await refresh();
  };
  const resolve = async (id: string, isResolved: boolean) => {
    await $fetch(`/api/comments/${id}` as string, { method: "PUT", body: { isResolved } });
    await refresh();
  };
  const remove = async (id: string) => {
    await $fetch(`/api/comments/${id}` as string, { method: "DELETE" });
    await refresh();
  };

  return { people, presence, selection, isConnected, threads, openCount, nameOf, onActivity, comment, resolve, remove };
}
