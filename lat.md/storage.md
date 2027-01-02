# Storage

Users, workspaces, definitions, runs and snapshot claims live in Postgres, with documents and templates as JSON. Plugins and run results are files in Vercel Blob.

## Database

`DATABASE_URL` selects a Postgres server such as Neon. Without it the app uses PGlite, Postgres inside the Node process, with files in `.data/db`.

Both use the same schema and migrations. PGlite migrates when the app starts, and a server during the Vercel build. The local database is refused on Vercel, where files don't last.

Migrations only add things, because an older deployment can use the same database for a while. The schema `neon_auth` is Neon's, and no migration touches it. Users only reach their own rows, see [[accounts#Accounts#Row-level security]].

## Files

[[server/compute/files.ts]] keeps uploaded plugins, solver output and `.ghx` files in a private Vercel Blob store, or in a database table when there is no store.

Every path starts with `workspaces/<id>/`, so listing that folder gives a workspace's storage and removing it leaves nothing behind. Files are deleted with their plugin, definition or workspace, see [[storage#Storage#Cleaning up]]. On Vercel, runs are refused until a store is connected, so that files don't end up in two places.

## Saving

The editor page saves by itself shortly after a change. Each save names the revision it started from, and the API refuses it when the stored revision is newer.

This keeps two tabs from overwriting each other silently: the later one can download its version and reload. A run first waits for pending saves, so it always solves what is on the screen.

## Cleaning up

Postgres can't delete files or snapshots in the same transaction as a row. So triggers note in `cleanups` what a deleted row leaves behind, and the app removes it afterwards.

Triggers, because a row can also go along with its course, step or definition. It is the same idea as the changes for OpenFGA ([[organisations#Organisations#Keeping OpenFGA in step]]), and as an outbox elsewhere.

[[server/compute/cleanup.ts#cleanUp]] runs right after each delete. It takes rows by hiding them for an hour, and deletes them once the work is done, so a server that stops halfway loses nothing. Removing something twice does no harm. A delete never fails because of it.

Only what is in that table is removed. Nothing searches the store for files without a row, because deployments with their own databases can share one store, and would take each other's files for leftovers.

A workspace with a build running is deleted only after that was cancelled, since nobody could stop it any more.

### Every day

Vercel calls `/api/clean-up` once a day, with `CRON_SECRET` as proof. [[server/utils/daily-clean-up.ts#dailyCleanUp]] repairs what no request will come back to.

It ends runs that have been going for longer than any can, and settles those that are over but whose cost isn't known, before Vercel forgets their sandboxes. It notes which snapshots have expired, so that their storage stops counting. It deletes uploads that weren't finished within a day, and tries again what couldn't be removed.

Each part goes on when another fails, and the answer is then an error, so that Vercel shows it. Previews only run it when someone asks, because Vercel leaves their schedules off.
