# Editors

The app has one NodePen editor, the component of NodePen's Nuxt layer. Every definition opens in it, with the components of its workspace, or of its step in a course ([[courses]]), and in the theme of who looks at it.

## The component

[[nuxt.config.ts]] extends the layer `@adaptive-network/nodepen-nuxt`, which gives the definition page `<NodePenEditor>`. The page passes the document, components and results as props, and hears about edits as events.

An edit gives a new document, which goes back in as the prop. Results are a prop of their own, so a run never touches the document.

[[shared/nodepen.ts]] has loose types for what the app stores and passes along. NodePen's own types are only used at the component.

The components are in a collapsible sidebar in the editor, by Grasshopper tab and plugin. It lists the templates that the page passes, so in a step it has only what the step offers ([[courses#Courses#The editor of a step]]).

## Arranging

The button in the page's header lays the nodes out from left to right along their wires, and so does a right click on the canvas. With two or more nodes selected, only those move.

The layout is NodePen's own, made with dagre. The button runs the action in NodePen's store, which comes back as a normal edit. It is off while the editor is locked ([[runs#Runs#Locked editor]]).

## Over the canvas

The editor has an `overlay` slot for the app's own components, and the definition page puts a step's instructions there ([[courses#Courses#Instructions]]). Only those components react to the pointer.

Anything that belongs at a node goes in `<NodePenNodeAnchor>`, which follows the node. To outline nodes, pass `highlights` to the editor, as the comparison does ([[courses#Courses#Comparing scripts#Differences]]). NodePen's README describes all three.

## One per page

NodePen keeps its state in one store per page, so two editors on a page would show the same definition. Showing several side by side needs a store for each editor in `nodepen-nodes` first.

Going from one definition to another is fine: the editor empties the store when its page goes away.

## Package

The layer and its core are packed in `vendor/`, from the release's Git tag. They are on GitHub Packages too, but that asks for a token even to read, on every machine and build.

[[scripts/update-nodepen.mjs]] packs another release and points `package.json` at it. An override makes the layer use the same core as the app, because two cores would mean two stores.

## Styles

NodePen's styles are in the layer `nodes`, which has to come after Tailwind's `base`. Otherwise Tailwind's reset removes the borders and round corners of NodePen's buttons, so [[nuxt.config.ts]] sets the order in the page's head.

Colours and corners are CSS variables that the user's theme puts on `<html>` ([[accounts#Accounts#Presets]]). Dark mode also needs NodePen's own class there, which the definition page adds.

## History

Undo and redo belong to the app and not to the editor, which only says that someone asked for them.

[[app/composables/useDefinition.ts#useDefinition]] keeps the last documents and answers with an earlier or later one.
