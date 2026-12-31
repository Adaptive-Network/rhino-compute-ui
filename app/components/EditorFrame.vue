<script setup lang="ts">
import type { EditorProps, FromEditor, NodePenDocument, ToEditor } from "#shared/editor-protocol";

/** One NodePen version in an iframe. See lat.md/editors.md. */
const props = defineProps<EditorProps & { version: string }>();
const emit = defineEmits<{ change: [document: NodePenDocument]; undo: []; redo: []; run: []; script: [] }>();

const frame = useTemplateRef<HTMLIFrameElement>("frame");
const isReady = ref(false);
/** The document that the editor shows. It already has its own edits, so they aren't sent back. */
let shown: NodePenDocument | null = null;

const post = (message: ToEditor) => frame.value?.contentWindow?.postMessage(JSON.parse(JSON.stringify(message)), window.location.origin);
const all = (): EditorProps => ({ document: props.document, templates: props.templates, solution: props.solution, dark: props.dark, theme: props.theme });

function receive({ data, origin, source }: MessageEvent<FromEditor>) {
  if (origin !== window.location.origin || source !== frame.value?.contentWindow || data?.channel !== "nodepen") return;
  switch (data.type) {
    case "ready":
      shown = props.document;
      post({ channel: "nodepen", type: "load", props: all() });
      isReady.value = true;
      break;
    case "change":
      shown = data.document;
      emit("change", data.document);
      break;
    case "undo": emit("undo"); break;
    case "redo": emit("redo"); break;
    case "run": emit("run"); break;
    case "edit-script": emit("script"); break;
  }
}
onMounted(() => window.addEventListener("message", receive));
onUnmounted(() => window.removeEventListener("message", receive));

const update = (changes: Partial<EditorProps>) => isReady.value && post({ channel: "nodepen", type: "update", props: changes });
watch(() => props.document, (document) => {
  if (document === shown) return;
  shown = document;
  update({ document });
});
watch(() => props.templates, (templates) => update({ templates }));
watch(() => props.solution, (solution) => update({ solution }));
watch([() => props.dark, () => props.theme], ([dark, theme]) => update({ dark, theme }));
watch(() => props.version, () => (isReady.value = false));
</script>

<template>
  <div class="relative size-full bg-muted">
    <iframe :key="version" ref="frame" :src="`/editors/${version}/`" title="NodePen editor" class="size-full border-0" />
    <div v-if="!isReady" class="absolute inset-0 grid place-items-center bg-muted text-sm text-muted">
      <span class="flex items-center gap-2"><UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" /> Loading the editor</span>
    </div>
  </div>
</template>
