<script setup lang="ts">
import type { RunEvent, SolveOutput } from "#shared/runs";
import { describe } from "#shared/solution";

/** One run: its progress while it goes, then its timings, outputs and log. */
const props = defineProps<{ runId: string }>();
const emit = defineEmits<{ ended: [run: { id: string; status: string; hasOutput: boolean }] }>();
const toast = useToast();

const { data: run, refresh, error } = useFetch(() => `/api/runs/${props.runId}`, { key: () => `run-${props.runId}` });
const output = shallowRef<SolveOutput | null>(null);

const { events, stop } = useRunEvents(() => props.runId, async () => {
  await refresh();
  if (run.value) emit("ended", run.value);
});
watch(run, async (value) => {
  output.value = null;
  if (value?.hasOutput) output.value = await $fetch<SolveOutput>(`/api/runs/${value.id}/output`);
}, { immediate: true });

const logs = computed(() => events.value.flatMap((event) => (event.type === "Log" ? [event] : [])));
const milestones = computed(() => events.value.filter((event) => event.type !== "Log" && event.type !== "Failed"));
const start = computed(() => events.value[0]?.timestamp ?? 0);

const label = (event: RunEvent) => {
  switch (event.type) {
    case "StageStarted": return `Building the ${event.stage} snapshot`;
    case "StageFinished": return `Saved the ${event.stage} snapshot in ${formatMs(event.durationMs)}`;
    case "SandboxReady": return "Sandbox ready";
    case "RhinoStarting": return "Starting Rhino";
    case "RhinoReady": return `Rhino ready in ${formatMs(event.startupMs)}`;
    case "LibraryStarted": return "Reading the components";
    case "LibraryFinished": return `Found ${event.components} components, ${event.fromPlugins} from plugins and ${event.marked} marked for NodePen`;
    case "SolveStarted": return "Solving";
    case "SolveFinished": return `Solved in ${formatMs(event.durationMs)}`;
    default: return event.type;
  }
};
const timings = computed(() => {
  const t = run.value?.timings;
  return t ? ([["Sandbox", t.sandboxMs], ["Rhino startup", t.rhinoMs], ["Solve", t.solveMs], ["Total", t.totalMs]] as const).filter(([, ms]) => ms != null) : [];
});

const MAX_VALUES = 5;
const results = computed(() => output.value?.values?.map(({ ParamName, InnerTree }) => {
  const items = Object.values(InnerTree).flat();
  return { name: ParamName.replace(/^RH_OUT:/, ""), count: items.length, text: items.slice(0, MAX_VALUES).map(describe).join(", ") + (items.length > MAX_VALUES ? ", …" : "") };
}) ?? []);
const notes = computed(() => [
  ...(output.value?.computeErrors ?? []).map((text) => ({ text, isError: true })),
  ...[...(output.value?.warnings ?? []), ...(output.value?.computeWarnings ?? [])].map((text) => ({ text, isError: false })),
]);

async function cancel() {
  try {
    await $fetch(`/api/runs/${props.runId}`, { method: "DELETE" });
    stop();
  } catch (e) {
    toast.add({ title: "Couldn't cancel", description: errorText(e), color: "error" });
  }
  await refresh();
  if (run.value) emit("ended", run.value);
}
</script>

<template>
  <div class="space-y-5 text-sm">
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <div v-if="run" class="flex flex-wrap items-center gap-2">
      <RunStatusBadge :status="run.status" />
      <span class="text-muted">{{ formatAgo(run.createdAt) }}</span>
      <UButton v-if="run.status === 'running'" label="Cancel" size="xs" color="neutral" variant="outline" class="ml-auto" @click="cancel" />
      <UButton v-if="run.hasGhx" :to="`/api/runs/${run.id}/ghx`" external download label=".ghx" icon="i-lucide-download" size="xs" color="neutral" variant="outline" class="ml-auto" aria-label="Download the Grasshopper file" />
    </div>

    <UAlert v-if="run?.error" color="error" variant="subtle" title="The run failed" :ui="{ description: 'whitespace-pre-wrap break-words max-h-60 overflow-auto' }" :description="run.error" />

    <dl v-if="timings.length" class="grid grid-cols-2 gap-2">
      <div v-for="[name, ms] in timings" :key="name" class="rounded-md bg-muted px-3 py-2">
        <dt class="text-xs text-muted">{{ name }}</dt>
        <dd class="font-semibold tabular-nums">{{ formatMs(ms) }}</dd>
      </div>
    </dl>

    <p v-if="run?.vercelUsd != null" class="text-muted">Cost about {{ formatUsd(run.vercelUsd + (run.rhinoUsd ?? 0)) }}: {{ formatUsd(run.vercelUsd) }} for Vercel and {{ formatUsd(run.rhinoUsd) }} for Rhino.</p>

    <section v-if="milestones.length">
      <h3 class="mb-2 font-semibold">Progress</h3>
      <ol class="space-y-1">
        <li v-for="(event, i) in milestones" :key="i" class="flex gap-3">
          <span class="w-14 shrink-0 text-right text-muted tabular-nums">{{ ((event.timestamp - start) / 1000).toFixed(1) }} s</span>
          <span>{{ label(event) }}</span>
        </li>
      </ol>
    </section>

    <section v-if="notes.length">
      <h3 class="mb-2 font-semibold">Messages</h3>
      <ul class="space-y-1">
        <li v-for="(note, i) in notes" :key="i" class="flex gap-2">
          <UIcon :name="note.isError ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" class="mt-0.5 size-4 shrink-0" :class="note.isError ? 'text-error' : 'text-warning'" />
          <span class="min-w-0 break-words">{{ note.text }}</span>
        </li>
      </ul>
    </section>

    <section v-if="results.length">
      <h3 class="mb-2 font-semibold">Outputs</h3>
      <dl class="divide-y divide-default">
        <div v-for="result in results" :key="result.name" class="py-2">
          <dt class="flex justify-between gap-2"><span class="font-medium">{{ result.name }}</span><span class="shrink-0 text-muted tabular-nums">{{ result.count }} {{ result.count === 1 ? "item" : "items" }}</span></dt>
          <dd class="break-words text-muted">{{ result.text || "Empty" }}</dd>
        </div>
      </dl>
    </section>

    <UCollapsible v-if="logs.length">
      <UButton :label="`Log (${logs.length} ${logs.length === 1 ? 'line' : 'lines'})`" icon="i-lucide-terminal" size="xs" color="neutral" variant="outline" />
      <template #content>
        <pre class="mt-2 max-h-80 overflow-auto rounded-md bg-ink-900 p-3 text-xs text-ink-100">{{ logs.map((log) => `[${log.source}] ${log.line}`).join("\n") }}</pre>
      </template>
    </UCollapsible>
  </div>
</template>
