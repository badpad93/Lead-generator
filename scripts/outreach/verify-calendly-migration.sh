#!/usr/bin/env bash
# Apex outreach: verify the Calendly bookings migration on a THROWAWAY
# local Postgres (16+) with synthetic rows. Never point this at a real
# Supabase project.
#
#   PGBIN=/usr/lib/postgresql/16/bin scripts/outreach/verify-calendly-migration.sh
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /var/tmp/outreach-pg.XXXXXX)"
RUNAS=()
if [ "$(id -u)" = "0" ]; then chown postgres "$WORK"; RUNAS=(su postgres -c); fi
run() { if [ ${#RUNAS[@]} -gt 0 ]; then "${RUNAS[@]}" "$*"; else bash -c "$*"; fi; }
PORT="${PORT:-54333}"
cleanup() { run "$PGBIN/pg_ctl -D $WORK/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
run "$PGBIN/initdb -D $WORK/data -A trust -U postgres" >/dev/null
run "$PGBIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK -c listen_addresses=' -l $WORK/log start" >/dev/null
sleep 2
cp -r "$ROOT/supabase" "$WORK/supabase"
[ "$(id -u)" = "0" ] && chown -R postgres "$WORK/supabase"
psql -h "$WORK" -p "$PORT" -U postgres -d postgres -qc "CREATE DATABASE outreach_calendly"
psql -h "$WORK" -p "$PORT" -U postgres -d outreach_calendly -v ON_ERROR_STOP=1 -q \
  -f "$WORK/supabase/tests/outreach_calendly_harness.sql"
