#!/usr/bin/env bash
# Verify the 2026-12-29 production reconcile package on a THROWAWAY local
# Postgres (16+) with synthetic rows. Never point this at a real Supabase
# project.
#
#   PGBIN=/usr/lib/postgresql/16/bin scripts/migration-reconciliation/verify-reconcile-package.sh
#
# Steps:
#   1. Build the production-shaped schema and synthetic seed, apply the
#      package twice and assert the end state (supabase/tests/reconcile_20261229_harness.sql).
#   2. Replay the hourly invoice reminder cron over the resulting invoices
#      with the real nextStageFor: no pre-existing invoice may be emailed.
#   3. Show that the ORIGINAL 031 file fails against this shape and leaves
#      profiles_role_check untouched when run as one transaction.
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /var/tmp/reconcile-pg.XXXXXX)"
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
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c "CREATE DATABASE reconcile_20261229"
cd "$WORK"

echo "== 1. harness"
if ! "${PSQL[@]}" -d reconcile_20261229 -f supabase/tests/reconcile_20261229_harness.sql > "$WORK/harness.log" 2>&1; then
  grep -E "PASS|FAIL|ERROR|package" "$WORK/harness.log" || tail -20 "$WORK/harness.log"
  echo "FAIL: harness"; exit 1
fi
grep -E "PASS|HARNESS|package" "$WORK/harness.log"

echo "== 2. reminder cron replay"
"${PSQL[@]}" -d reconcile_20261229 -At -c "
  SELECT coalesce(json_agg(json_build_object('sent_at', sent_at, 'due_date', due_date, 'last_reminder_stage', last_reminder_stage)), '[]')
    FROM public.invoices
   WHERE status IN ('open','partially_paid','overdue') AND balance_due_cents > 0" > "$WORK/invoices.json"
node "$ROOT/scripts/migration-reconciliation/reminder-sim.mjs" "$WORK/invoices.json"

echo "== 3. original 031 against this shape (expected to fail)"
BEFORE="$("${PSQL[@]}" -d reconcile_20261229 -At -c "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'profiles_role_check'")"
if "${PSQL[@]}" -d reconcile_20261229 -1 -f supabase/migrations/031_sales_markets.sql > "$WORK/031.log" 2>&1; then
  echo "FAIL: original 031 applied cleanly; expected a role-check violation"; exit 1
fi
grep -q "violated by some row" "$WORK/031.log" || { echo "FAIL: 031 failed for an unexpected reason:"; cat "$WORK/031.log"; exit 1; }
AFTER="$("${PSQL[@]}" -d reconcile_20261229 -At -c "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'profiles_role_check'")"
[ "$BEFORE" = "$AFTER" ] || { echo "FAIL: profiles_role_check changed after the failed 031"; exit 1; }
echo "PASS: original 031 fails on the role check and, as one transaction, changes nothing"

echo "ALL CHECKS PASSED"
