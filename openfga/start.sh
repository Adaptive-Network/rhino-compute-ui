#!/bin/sh
set -eu
# Migrating holds a lock for its whole session, which Neon's pooler can't keep, so it needs the direct address.
openfga migrate --datastore-engine postgres --datastore-uri "${OPENFGA_MIGRATE_URI:-$OPENFGA_DATASTORE_URI}" --log-level warn
export OPENFGA_DATASTORE_ENGINE=postgres OPENFGA_PLAYGROUND_ENABLED=false OPENFGA_METRICS_ENABLED=false
export OPENFGA_HTTP_ADDR="0.0.0.0:${PORT:-8080}" OPENFGA_GRPC_ADDR=127.0.0.1:8081
exec openfga run
