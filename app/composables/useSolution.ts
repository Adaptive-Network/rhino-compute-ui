import { toDisplayBatch } from "#shared/display";
import type { Solution } from "#shared/editor-protocol";
import type { SolveOutput } from "#shared/runs";
import { toSolution } from "#shared/solution";

/** A run's output, ready for the editor. `color` is that of the 3D preview. */
export function useSolution(color: () => string) {
  const solution = shallowRef<Solution | null>(null);
  const skipped = ref(0);
  let url: string | null = null;
  let latest = "";

  const forget = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
  };
  onScopeDispose(forget);

  async function show(runId: string) {
    latest = runId;
    const output = await $fetch<SolveOutput>(`/api/runs/${runId}/output`);
    const preview = toDisplayBatch(await useRhino(), output, color());
    if (latest !== runId) return;
    forget();
    if (preview.batch) url = URL.createObjectURL(new Blob([JSON.stringify(preview.batch)], { type: "application/json" }));
    skipped.value = preview.skipped;
    solution.value = toSolution(runId, output, url);
  }

  watch(color, () => solution.value && show(latest));

  return { solution, skipped, show };
}
