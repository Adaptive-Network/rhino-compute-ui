# Storage

Users, workspaces, definitions, runs and snapshot claims live in Postgres, with documents and templates as JSON. Plugins and run results are files in Vercel Blob.

## Database

`DATABASE_URL` selects a Postgres server such as Neon. Without it the app uses PGlite, Postgres inside the Node process, with files in `.data/db`.

Both use the same schema and migrations. PGlite migrates when the app starts, and a server during the Vercel build. The local database is refused on Vercel, where files don't last.

Migrations only add things, because an older deployment can use the same database for a while. The schema `neon_auth` is Neon's, and no migration touches it. Users only reach their own rows, see [[accounts#Accounts#Row-level security]].

## Files

[[server/compute/files.ts]] keeps uploaded plugins, solver output and `.ghx` files in a private Vercel Blob store, or in a database table when there is no store.

Every path starts with `workspaces/<id>/`, so listing that folder gives a workspace's storage and removing it leaves nothing behind. Files are deleted with their plugin, definition or workspace. On Vercel, runs are refused until a store is connected, so that files don't end up in two places.

## Saving

The editor page saves by itself shortly after a change. Each save names the revision it started from, and the API refuses it when the stored revision is newer.

This keeps two tabs from overwriting each other silently: the later one can download its version and reload. A run first waits for pending saves, so it always solves what is on the screen.
