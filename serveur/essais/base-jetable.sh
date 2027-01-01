#!/usr/bin/env bash
# base-jetable.sh <commande…> : démarre une base PostgreSQL 19 neuve dans PGHOST, joue la commande, arrête la base.
set -euo pipefail
: "${PGHOST:?dossier du socket, à créer}" "${PGPORT:?}" "${PGUSER:?}" "${PGDATABASE:?}"
mkdir -m 700 "$PGHOST"
initdb -D "$PGHOST/data" -U "$PGUSER" -E UTF8 --locale=C --auth-local=trust --auth-host=reject > "$PGHOST/initdb.log"
trap 'pg_ctl -D "$PGHOST/data" -m fast -w stop' EXIT
pg_ctl -D "$PGHOST/data" -l "$PGHOST/base.log" -o "-k $PGHOST -p $PGPORT -c listen_addresses=" -w start
createdb "$PGDATABASE"
"$@"
