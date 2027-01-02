# Runs

A run solves a copy of a definition. It is a Workflow SDK workflow, so it survives deploys and long waits, and the page follows it through a stream of events.

The run keeps its own copy of the document, so later edits don't change what a finished run shows.

## Solve

[[server/workflows/run.ts#solveDefinition]] makes sure the snapshot exists, boots a throwaway sandbox from it, starts Compute, runs the solver, and stores the result.

The solver is `nodepen-solve`, a .NET 10 program in the sandbox. It turns the document into a `.ghx` with the converter, sends it to Compute on localhost, and writes one JSON file. Conversion happens there because the converter is .NET, which Vercel functions don't have.

The workflow polls the sandbox and sleeps in between. The sandbox can reach only Rhino's licence server, gets the licence token at boot, and is stopped at the end whatever happens, because a running Compute costs money.

## Starting and cancelling

A run is a row in Postgres and a workflow at Vercel, which can't be written together. So either may be there without the other, and both ends check.

The first step of a workflow is [[server/compute/store.ts#beginRun]], which notes its id on the run. If the run has ended by then, nothing else happens. A server that stops between the row and the workflow leaves a run that never goes on, which the daily clean-up ends ([[storage#Storage#Cleaning up#Every day]]).

[[server/utils/end-run.ts#endRun]] first stops the workflow and the sandbox, and only then marks the run. When something fails, the run is still running for its user, who can cancel it again. If the workflow began meanwhile, that is stopped as well.

[[server/compute/sandbox.ts#stopRun]] throws when Vercel can't be reached, so that its step is repeated, because a running Rhino costs money. The last resort is the sandbox's own time limit, `SOLVE_TIMEOUT_MIN`.

## Locked editor

From Run until the run ends, the definition can be read but not changed: NodePen is not editable, and the name and workspace are disabled. So the results belong to what is on the canvas.

Panning, zooming and selecting still work. The page follows the run through its list of runs and not only through the side panel, so it also unlocks with the panel closed. Cancelling the run unlocks it too.

The lock is only in the page that is open. A second tab can still edit, because a run solves its own copy.

## Local target

With `LOCAL_COMPUTE_URL`, the same .NET program runs on this machine against that Compute, without a sandbox.

[[scripts/fake-compute.mjs]] stands in for Compute during development. It answers with sample data and says so in a warning.

## Snapshots

Installing Rhino takes minutes, so runs start from snapshots: one base, and one for each workspace with plugins.

Names contain a hash of `vm/`, the packages and the uploaded files ([[server/compute/policy.ts#imageName]]), so a change leads to a new snapshot without a version number. A successful build deletes the workspace's older snapshots.

Vercel deletes a snapshot that nothing has started from for 30 days, so a base that a new `vm/` replaced goes by itself. A workspace's snapshot holds all of its base, so runs there go on when the base has expired. Whatever is missing is built again, which takes the next run a few minutes.

### One builder at a time

Runs that need the same missing snapshot must not build it twice. The first claims its name in the database, and the others wait until it is ready.

A failed or cancelled run gives up its claims and deletes the half-built sandbox. A snapshot that is marked ready but no longer exists is claimed again.

## Results

The solver's output stays in Compute's format and is decoded in the browser, where rhino3dm can read Rhino geometry.

### Canvas values

Each output is named after the node and port it came from, so [[shared/solution.ts#toSolution]] can put its values and messages on the matching port.

### 3D preview

[[shared/display.ts#toDisplayBatch]] builds the model that NodePen's viewer loads, from meshes, curves and points.

rhino3dm can't mesh breps and SubDs, so the solver asks Compute to do that and adds the meshes to its output. Geometry without a preview is counted and reported.
