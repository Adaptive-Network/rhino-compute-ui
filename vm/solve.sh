#!/usr/bin/env bash
# Usage: solve.sh [--library] <folder>. Runs nodepen-solve against the local Compute; its output is streamed from solve.log.
set -euo pipefail
RHINO_COMPUTE_KEY=$(sed -n 's/^RHINO_COMPUTE_KEY=//p' /etc/rhino-compute/environment)
export RHINO_COMPUTE_KEY COMPUTE_URL=http://localhost:5000
folder="${*: -1}"
exec dotnet /opt/nodepen-solve/nodepen-solve.dll "$@" > "$folder/solve.log" 2>&1
