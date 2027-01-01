# Architecture

One Nuxt app holds the editors, the store and the API. Each run gets its own Vercel Sandbox with Rhino.Compute, which the app drives from outside.

A definition refers to an editor version ([[editors]]) and a workspace ([[workspaces]]), which belongs to a user ([[accounts]]). Pressing Run stores a copy of it as a run ([[runs]]) and starts a durable workflow.

## Same techniques as Compute-Container-Test

Snapshots, network rules, users and secrets in the sandbox follow the Compute-Container-Test repository, so its lat.md applies to `vm/` and [[server/compute/sandbox.ts]] too.

The differences: this app uses Neon Auth instead of Keycloak and has no script storage, the input is a NodePen document instead of a `.gh` file, and results are mapped back to canvas ports.

## Access

Every request for data needs a signed-in user on the list of allowed people ([[accounts]]), because every run bills a Rhino team and a Vercel team.

A deployment without the settings for that refuses every request instead of being open. Requests from other sites that change something are refused, since browsers can attach cookies to those too. The workflow engine's own routes are exempt. Pages, scripts and the editor bundles are public and hold no data.
