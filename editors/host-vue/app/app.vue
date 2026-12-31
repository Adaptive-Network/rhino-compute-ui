<script setup lang="ts">
import { onMounted, shallowRef } from "vue";
import type { EditorProps } from "./editor-protocol";
import { connect, send } from "./bridge";

const props = shallowRef<EditorProps | null>(null);
onMounted(() => connect((next) => (props.value = next)));

const change = (document: any) => {
  props.value = { ...props.value!, document };
  send({ type: "change", document });
};
</script>

<template>
  <main>
    <NodePenEditor
      v-if="props"
      :document="(props.document as any)"
      :templates="(props.templates as any)"
      :solution="(props.solution as any)"
      :panels="['info', 'controls', 'library']"
      @update:document="change"
      @undo="send({ type: 'undo' })"
      @redo="send({ type: 'redo' })"
      @run="send({ type: 'run' })"
      @edit-script="send({ type: 'edit-script', script: $event })"
    />
  </main>
</template>

<style>
body { margin: 0; }
main { height: 100vh; }
</style>
