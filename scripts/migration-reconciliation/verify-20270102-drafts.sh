#!/usr/bin/env bash
# Verify the 2027-01-02 draft migrations on a THROWAWAY local Postgres (16+)
# with synthetic rows. Never point this at a real Supabase project.
#
#   PGBIN=/usr/lib/postgresql/16/bin scripts/migration-reconciliation/verify-20270102-drafts.sh
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PORT="${PORT:-54335}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /var/tmp/drafts-pg.XXXXXX)"
run() { if [ "$(id -u)" = "0" ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
if [ "$(id -u)" = "0" ]; then chown postgres "$WORK"; fi
cleanup() { run "$PGBIN/pg_ctl -D $WORK/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
run "$PGBIN/initdb -D $WORK/data -A trust -U postgres" >/dev/null
run "$PGBIN/pg_ctl -D $WORK/data -w -o '-p $PORT -k $WORK -c listen_addresses=' -l $WORK/log start" >/dev/null
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -qAt)
for name in machine_listings_access restore_missing_objects; do
  "${PSQL[@]}" -d postgres -c "CREATE DATABASE $name"
  "${PSQL[@]}" -d "$name" -f "$ROOT/supabase/tests/${name}_harness.sql" 2>&1 | grep -v NOTICE
done
