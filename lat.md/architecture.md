# Architecture

One Nuxt app holds the editors, the store and the API. Each run gets its own Vercel Sandbox with Rhino.Compute, which the app drives from outside.

A definition refers to an editor version ([[editors]]) and a workspace ([[workspaces]]). Pressing Run stores a copy of it as a run ([[runs]]) and starts a durable workflow.

## Same techniques as Compute-Container-Test

Snapshots, network rules, users and secrets in the sandbox follow the Compute-Container-Test repository, so its lat.md applies to `vm/` and [[server/compute/sandbox.ts]] too.

The differences: this app has no identity provider or script storage, the input is a NodePen document instead of a `.gh` file, and results are mapped back to canvas ports.

## Access

The deployed app has one shared password, because every run bills a Rhino team and a Vercel team.

It is HTTP basic authentication from `APP_PASSWORD`. A deployment without one refuses every request instead of being open. Requests from other sites that change something are refused, since browsers attach the password to those too. The workflow engine's own routes are exempt. Static files, which include the editor bundles, are served by Vercel's CDN without the password and hold nothing private.
