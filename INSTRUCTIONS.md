# Instructions

How to get from a clone to real runs, and how to change the parts you will want to change. Each step ends with a **Check**.

## 1. Run it on your machine, without Rhino

```bash
corepack enable
pnpm install
pnpm run setup
pnpm fake-compute                                    # terminal 1
LOCAL_COMPUTE_URL=http://localhost:6500 pnpm dev     # terminal 2 (PowerShell: $env:LOCAL_COMPUTE_URL="http://localhost:6500"; pnpm dev)
```

**Check:** create a definition from the sample at http://localhost:3000, press **Run**, and see values on the wires. The panel says that the results are samples.

The converter and the solver are real here; only Rhino is replaced. If you have Rhino on Windows, point `LOCAL_COMPUTE_URL` at your own Rhino.Compute to get real results without a sandbox.

> **Worth knowing:** there is no database to install. Without `DATABASE_URL`, the app uses PGlite, which is Postgres compiled to WebAssembly, with its files in `.data/db`. The same Drizzle schema and migrations run on Neon.

## 2. Deploy to Vercel

1. Create a Vercel project from this repository. `vercel.json` already sets the build command.
2. Create a Neon project and copy its **pooled** connection string.
3. Add these environment variables in **Settings > Environment Variables**:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Neon connection string. The build creates the tables |
| `APP_PASSWORD` | A password you choose. Without it, a deployed app answers 503 |
| `CORE_HOUR_BILLING_TOKEN` | From Rhino Accounts, the same as in Compute-Container-Test |
| `BASE_IMAGE` | See step 3 |

**Check:** the site asks for a password, and `/api/status` shows `"database":"postgres"`.

## 3. Make the base image available

Sandboxes start from a small Ubuntu image in Vercel's registry, and images belong to a project. Choose one:

- **Build it for this project:** `vercel link`, then `cd image && vercel vcr build docker image rhino-base:noble --push -- --provenance=false`. Set `BASE_IMAGE=rhino-base:noble`.
- **Reuse the one from Compute-Container-Test:** share that repository with this project, and set `BASE_IMAGE=<team>/<project>/rhino-base:noble`.

**Check:** **Node sets > Build snapshot** goes through "Building the base snapshot". This installs Rhino and takes several minutes, once. Later runs start from the snapshot.

> **Worth knowing:** a snapshot's name contains a hash of `vm/` and of the node set's packages. Change `install.sh`, or add a package, and the next run builds a new snapshot by itself. There is no version number to raise.

To use sandboxes from your own machine, run `vercel env pull .env` and leave `LOCAL_COMPUTE_URL` empty.

## 4. Add an editor version

Add an entry to `editors/versions.json`:

```json
{ "id": "my-branch", "label": "My branch", "description": "Trying a new wire style", "flavor": "vue", "ref": "<full commit hash>", "layer": "src/packages/nuxt" }
```

Then run `pnpm editors:build my-branch`. To try commits that you haven't pushed, set `NODEPEN_REPO` to the path of your local checkout.

Leave `layer` out for `"flavor": "react"`. If a version has other props than its neighbours, the place to adapt it is `editors/host-vue` or `editors/host-react`.

**Check:** the new version is in the editor menu, and a definition keeps its content when you switch to it.

## 5. Add a node set

On **Node sets > New node set**, upload a JSON list of NodePen templates (the format of `server/seed/gh1-templates.json`) and list the Yak packages that the components come from, with their versions.

## 6. Change the database

Edit `server/db/schema.ts`, then `pnpm db:generate`, and commit the new file in `server/db/migrations`. Local databases migrate when the app starts, Neon when Vercel builds.

## Troubleshooting

| You see | Do this |
|---|---|
| "Loading the editor" never ends | `pnpm editors:build` |
| `Cannot find module ... vm-assets.gen` | `pnpm vm:embed` |
| `nodepen-solve gave no result. Did you run pnpm vm:build?` | `pnpm vm:build` |
| `BASE_IMAGE` can't be found | Images belong to a project. See step 3 |
| "Couldn't start the run" with an authorization error locally | `VERCEL_OIDC_TOKEN` expired: `vercel env pull .env` |
| A node is missing from the results | The messages of the run say which nodes the converter left out |

## Checks before you commit

```bash
pnpm test && pnpm typecheck && lat check
```
