#!/bin/bash
# Copia los datos de production a Dev (nunca al revés). Ver scripts/sync-db.js.
# Uso: bash scripts/sync-db.sh
exec node "$(cd "$(dirname "$0")" && pwd)/sync-db.js" "$@"
