# Storage

Node sets, definitions, runs and snapshot claims live in Postgres. NodePen documents and templates are stored whole as JSON.

## Database

`DATABASE_URL` selects a Postgres server such as Neon. Without it the app uses PGlite, Postgres inside the Node process, with files in `.data/db`.

Both use the same schema and migrations. PGlite migrates when the app starts, and a server during the Vercel build. The local database is refused on Vercel, where files don't last.

## Saving

The editor page saves by itself shortly after a change. Each save names the revision it started from, and the API refuses it when the stored revision is newer.

This keeps two tabs from overwriting each other silently: the later one can download its version and reload. A run first waits for pending saves, so it always solves what is on the screen.
