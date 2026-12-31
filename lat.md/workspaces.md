# Workspaces

A workspace is Grasshopper with a choice of plugins: it decides which components the editor offers, and what is installed in the sandboxes of its runs.

Components and packages are kept together because a component without its plugin can be drawn but not solved.

## Built-in workspaces

The app adds three workspaces to an empty store, from the templates that nodepen-nodes and node-pen-converter ship. They can't be changed or deleted, and have no plugins.

## Components

The editor offers Grasshopper's default components, and those that the last build found in the workspace's plugins ([[shared/templates.ts#visibleTemplates]]).

A workspace can show only the plugin components marked for NodePen. A component is marked when `NodePen` is one of its Grasshopper keywords, which a plugin author sets in code without depending on NodePen. Everything is read and stored either way, so changing the setting needs no build.

A workspace can also bring its own list instead of the default components. Plugin components are then added to that list.

## Uploaded plugins

Plugins that aren't on Yak are uploaded as a `.gha`, or a `.zip` or `.yak` with one in it. [[server/compute/plugin.ts#toYak]] checks the file and repackages it.

It becomes a Yak package for any platform, so that Yak installs it the same way as a published one and Rhino finds it. Files arrive in parts, because Vercel limits the size of a request.

## Building

[[server/workflows/run.ts#buildWorkspace]] installs the packages and plugins in the workspace's own snapshot, then starts it once to read its components.

Only Grasshopper can tell what a `.gha` contains, so a small plugin of ours, `vm/nodepen-library`, is part of the base snapshot. The solver runs a definition with its one component, which lists every loaded component as NodePen templates.

The page builds after each change of plugins. A run also builds a missing snapshot, but doesn't read components.

## Usage

The workspace page shows sandbox runs, their average runtime, saved definitions and stored files. The first two come from Vercel's list of sandboxes.

Each sandbox has its workspace as a tag, so [[server/compute/usage.ts#syncSandboxes]] can ask for one workspace only. Builds count too. The base snapshot belongs to no workspace, so it isn't counted.

Vercel removes stopped sandboxes from its list after 14 days. The app therefore copies the list to its database after every run and whenever the numbers are shown, and adds up the copy. With [[runs#Runs#Local target]] there are no sandboxes, and the page shows the app's own runs instead.

## Spend

Each workspace shows what it has cost on Vercel and on Rhino Compute, and so does each run. Both are estimates, because neither service reports the cost of one sandbox.

Vercel does report the CPU time, memory and duration of each, and [[shared/prices.ts#sandboxUsd]] applies its list prices. Sandboxes also have their run as a tag, so a run is charged for a snapshot that it had to build. [[shared/prices.ts#rhinoUsd]] charges every vCPU from the start of Rhino until the sandbox stopped. McNeel bills by core and doesn't define one for virtual machines.

Snapshots cost storage until they are deleted, which only the workspace's total has. The base snapshot is for everyone, so its cost is kept apart and shown with the total of the app. Blob storage, hosting and any credit of the Vercel plan are left out.

The amounts are stored with each sandbox, so new prices don't change old numbers, and they stay when a run or workspace is deleted. Deleting a sandbox also removes it from Vercel's list, so [[server/compute/usage.ts#retireSandbox]] reads it a last time first.

## Themes

Each workspace has a theme ([[shared/themes.ts#themes]]), a set of NodePen's own CSS variables. It applies to the editor, the page around it, and the workspace's page and card.

Indigo and Clay are presets of NodePen's theme editor, and Monotone is this app's. The dark versions are all ours, because the presets are light only. An empty store gets one ordinary workspace for each of them.

The app passes the variables to the editor's iframe, and derives its own colours from the same ones. Older NodePen versions apply fewer: corners need the released Nuxt package, and the upstream React version has no variables, so there only the app around it changes.

## Unknown nodes

A definition can hold nodes that its workspace lacks, for example after a switch. The editor page counts them, and a run leaves them out with a warning for each.

## Grasshopper 2

Grasshopper 2 workspaces can only be edited. The converter writes Grasshopper 1 files, so runs and builds of them are refused.
