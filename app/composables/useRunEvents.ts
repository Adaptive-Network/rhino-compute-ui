import type { RunEvent } from "#shared/runs";

/** The live events of a run. The browser reconnects by itself and continues after the last event that it got. */
export function useRunEvents(runId: () => string | null, onEnd: () => void) {
  const events = ref<RunEvent[]>([]);
  let source: EventSource | undefined;

  watch(runId, (id) => {
    source?.close();
    events.value = [];
    if (!id) return;
    const current = (source = new EventSource(`/api/runs/${id}/events`));
    current.onmessage = ({ data }) => events.value.push(JSON.parse(data));
    current.addEventListener("end", () => {
      current.close();
      onEnd();
    });
  }, { immediate: true });
  onScopeDispose(() => source?.close());

  return { events, stop: () => source?.close() };
}
