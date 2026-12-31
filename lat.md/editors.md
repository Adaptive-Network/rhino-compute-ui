# Editors

Every NodePen version is built from a pinned commit into static files, and runs in an iframe that exchanges messages with the app.

An iframe keeps versions apart: each brings its own framework, store and global styles, and Vue and React builds can't affect each other or Nuxt UI.

## Versions

[[editors/versions.json]] lists the versions by commit. [[scripts/build-editors.mjs]] builds each into `public/editors/<id>`, and caches the result by commit, host and protocol.

A version is `vue` (the Nuxt layer) or `react` (the package). Its host page in `editors/host-vue` or `editors/host-react` turns the version's props and events into the protocol, so differences between versions stay there.

## Protocol

[[shared/editor-protocol.ts]] defines the messages. An editor says `ready`, gets everything with `load`, and later gets only what changed with `update`.

The app never sends a change back to the editor that made it. That would overwrite edits made in the meantime.

## History

Undo and redo belong to the app, not to an editor, so they survive a switch to another version.

[[app/composables/useDefinition.ts#useDefinition]] keeps the last documents and answers the editor's undo and redo events with a new document.
