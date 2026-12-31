---
lat:
  require-code-mention: true
---
# Tests

Vitest covers the logic that can fail silently: result mapping, snapshot claims and run states. They use PGlite in memory and need no accounts.

The editors and the .NET solver were checked by hand in a browser against the stand-in Compute. No automated test starts a sandbox or a real Rhino.

## Results

Output in Compute's format has to become values and geometry that NodePen understands.

### Values reach their port

Values land on the node and port that the solver recorded, with their branches in order.

### Plain text survives

Text that isn't valid JSON is shown as it is, because Compute returns strings without quotes in some cases.

### Meshes load in NodePen's viewer

The batch is parsed with the same library as the viewer, so a wrong byte layout fails here and not on the canvas.

### Breps use the meshes from the sandbox

A brep is drawn with the meshes that the solver added, and counts as skipped when there are none.

### Curves and points

Curves become polylines and points keep their coordinates.

## Snapshots

Claims decide who builds a snapshot, and mistakes there cost sandbox time.

### Names follow the packages

The order of the packages doesn't matter, but any other version gives another name.

### Only one run builds

When two runs claim the same missing snapshot, one gets it and the other waits.

### Lost snapshots are rebuilt

A snapshot that the database calls ready but Vercel no longer has is claimed again.

### Failed builds are cleaned up

A failed run deletes the sandbox it was building and frees the name for the next run.

## Runs

States of a run that depend on more than one writer or on settings.

### Cancelled runs stay cancelled

A workflow that finishes after its run was cancelled doesn't change the status.

### Missing settings

The app names the settings that are missing before it starts anything.
