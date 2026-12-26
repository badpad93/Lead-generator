#!/usr/bin/env bash
# Phase 0A: verify the Phase 0A migrations (RLS hardening, safe lead merge) on a THROWAWAY local
# Postgres (16+). Never point this at a real Supabase project.
#
#   PGBIN=/usr/lib/postgresql/16/bin scripts/phase0a/verify-rls-migration.sh
#
# Creates a temporary cluster, runs supabase/tests/phase0a_rls_harness.sql,
# prints the result, and deletes the cluster.
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /var/tmp/phase0a-pg.XXXXXX)"
RUNAS=()
if [ "$(id -u)" = "0" ]; then chown postgres "$WORK"; RUNAS=(su postgres -c); fi
run() { if [ ${#RUNAS[@]} -gt 0 ]; then "${RUNAS[@]}" "$*"; else bash -c "$*"; fi; }
PORT="${PORT:-54331}"
cleanup() { run "$PGBIN/pg_ctl -D $WORK/data stop -m immediate" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
run "$PGBIN/initdb -D $WORK/data -A trust -U postgres" >/dev/null
run "$PGBIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK -c listen_addresses=' -l $WORK/log start" >/dev/null
sleep 2
cp -r "$ROOT/supabase" "$WORK/supabase"
[ "$(id -u)" = "0" ] && chown -R postgres "$WORK/supabase"
for h in phase0a_rls_harness phase0a_lead_merge_harness phase0a_storage_harness phase0a_delete_archive_harness phase0b_combined_order_harness phase0b_reverse_order_harness phase0b_production_shape_harness phase0b_public_rpc_views_harness; do
  db="${h//_harness/}"
  psql -h "$WORK" -p "$PORT" -U postgres -d postgres -qc "CREATE DATABASE $db"
  psql -h "$WORK" -p "$PORT" -U postgres -d "$db" -v ON_ERROR_STOP=1 -q \
    -f "$WORK/supabase/tests/$h.sql"
done
