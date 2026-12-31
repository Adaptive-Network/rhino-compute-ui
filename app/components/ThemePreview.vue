<template>
  <!-- Two nodes and a wire in the page's theme. The editor itself would take seconds to load. -->
  <div class="node-card overflow-hidden" role="img" aria-label="How nodes and wires will look">
    <svg viewBox="0 0 320 360" class="size-full bg-(--ui-bg-muted)" preserveAspectRatio="xMidYMid slice" font-family="var(--np-font-panel, var(--font-sans))" font-size="15" font-weight="600">
      <defs><pattern id="preview-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="var(--np-grid-stroke, var(--ui-border))" /></pattern></defs>
      <rect width="320" height="360" fill="url(#preview-grid)" />
      <path d="M170 114 C 225 114, 85 246, 140 246" fill="none" stroke="var(--np-wire-stroke, var(--outline))" stroke-width="3" />
      <g v-for="node in [{ x: 50, y: 78, name: 'Slider' }, { x: 140, y: 210, name: 'Circle' }]" :key="node.name" :transform="`translate(${node.x} ${node.y})`">
        <rect y="5" width="120" height="72" fill="var(--node-shadow)" :style="{ rx: 'var(--np-node-radius, 7px)' }" />
        <rect width="120" height="72" fill="var(--np-node-fill, var(--ui-bg))" stroke="var(--outline)" stroke-width="2" :style="{ rx: 'var(--np-node-radius, 7px)' }" />
        <circle :cx="node.x === 50 ? 120 : 0" cy="36" r="5" fill="var(--ui-bg)" stroke="var(--outline)" stroke-width="2" />
        <text x="60" y="41" text-anchor="middle" fill="var(--outline)">{{ node.name }}</text>
      </g>
    </svg>
  </div>
</template>
