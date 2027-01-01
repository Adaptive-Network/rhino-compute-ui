#!/bin/sh
set -eu
# Its tables are in the database `openfga` beside the app's, so that a Neon branch copies both at the same moment.
if [ -z "${OPENFGA_DATASTORE_URI:-}" ]; then
  # Its driver doesn't know the setting that Neon adds for others.
  query=$(printf '%s' "$DATABASE_URL" | sed -n 's/^[^?]*?//p' | tr '&' '\n' | grep -v '^channel_binding=' | paste -sd '&' - || true)
  address=${DATABASE_URL%%\?*}
  OPENFGA_DATASTORE_URI="${address%/*}/openfga${query:+?$query}"
fi
export OPENFGA_DATASTORE_URI
# Migrating holds a lock for its whole session, which Neon's pooler can't keep, so it needs the direct address.
openfga migrate --datastore-engine postgres --datastore-uri "$(printf '%s' "$OPENFGA_DATASTORE_URI" | sed 's/-pooler\././')" --log-level warn
export OPENFGA_DATASTORE_ENGINE=postgres OPENFGA_PLAYGROUND_ENABLED=false OPENFGA_METRICS_ENABLED=false
export OPENFGA_HTTP_ADDR="0.0.0.0:${PORT:-8080}" OPENFGA_GRPC_ADDR=127.0.0.1:8081
if [ -n "${OPENFGA_AUTHN_PRESHARED_KEYS:-}" ]; then export OPENFGA_AUTHN_METHOD=preshared; fi
exec openfga run
