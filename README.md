# Learn Computational Design

Courses on computational design, with Grasshopper in the browser. Instructors make courses of chapters, lessons and steps, whose steps have a NodePen editor set up for them, and students work in it and keep track of their progress. Each run is solved by Rhino.Compute in a Vercel Sandbox of its own. Each user signs in with an emailed code and has their own workspaces and theme.

![A definition after a run](docs/editor.png)

**Try it without Rhino or Vercel** (Node 24, pnpm, .NET 10 SDK and Git):

```bash
pnpm install
pnpm run setup        # builds the .NET solver
pnpm fake-compute     # terminal 1: a stand-in for Rhino.Compute that answers with sample data
LOCAL_COMPUTE_URL=http://localhost:6500 pnpm dev      # terminal 2
```

[INSTRUCTIONS.md](INSTRUCTIONS.md) covers real runs, deploying, accounts, and how to update NodePen or add a workspace with plugins. [lat.md/](lat.md/lat.md) explains the design.

## Where things are

| Folder | What |
|---|---|
| `app/` | The Nuxt UI app |
| `vendor/` | The NodePen release that the app uses |
| `server/api/`, `server/db/` | API and storage (Drizzle on Postgres) |
| `server/workflows/run.ts` | A run, step by step (Workflow SDK) |
| `server/compute/` | Vercel Sandbox calls, snapshots, network rules, files, usage and spend |
| `vm/` | What gets installed in a sandbox, including the .NET 10 solver `nodepen-solve` and `nodepen-library`, which reads the components of plugins |
| `shared/` | Types and result decoding, used by both sides |

## Limits

- A workspace belongs to one user. Students only use it through a course.
- Any student can join any published course. There are no invitations, and no limit on how often students run.
- Runs are Grasshopper 1 only, without clusters. Grasshopper 2 workspaces can be edited.
- Existing `.gh` and `.ghx` files can't be opened. The converter only goes from NodePen to `.ghx`.
- A workspace starts with the 39 components that `nodepen-nodes` ships. Building it adds the rest of Grasshopper's and those of its plugins.
- Sandboxes run Linux, and [McNeel doesn't expect third-party plugins to work there yet](https://developer.rhino3d.com/guides/compute/compute-linux-getting-started/). Simple managed plugins are the best ones to try first.
- Snapshots, plugin installs and the component export haven't run on a real Rhino yet, only against the stand-in.
- NodePen's script editor isn't connected: scripts run, but you can't change their code here yet.
