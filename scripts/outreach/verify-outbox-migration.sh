#!/usr/bin/env bash
# Outreach A3: verify the outbox migration on a THROWAWAY local Postgres (16+)
# with synthetic rows, then check that parallel workers never claim the same
# row. Never point this at a real Supabase project.
#
#   PGBIN=/usr/lib/postgresql/16/bin scripts/outreach/verify-outbox-migration.sh
set -euo pipefail
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /var/tmp/outbox-pg.XXXXXX)"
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
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -qAt)
"${PSQL[@]}" -d postgres -c "CREATE DATABASE outreach_outbox"
"${PSQL[@]}" -d outreach_outbox -f "$WORK/supabase/tests/outreach_outbox_harness.sql"

# Parallel workers: 60 due rows, 6 workers claiming 10 at a time.
"${PSQL[@]}" -d outreach_outbox -c "
  UPDATE public.platform_feature_flags SET enabled = true WHERE key = 'outreach.apex_enabled';
  UPDATE public.outreach_settings SET hourly_send_cap = 500;
  INSERT INTO public.outreach_messages (idempotency_key, template, template_version, recipient_email, source)
  SELECT 'apex:welcome:v1:user:par' || g, 'welcome', 'apex.welcome.v1', 'par' || g || '@example.test', 'staff'
  FROM generate_series(1, 60) g;"
for w in 1 2 3 4 5 6; do
  "${PSQL[@]}" -d outreach_outbox -c "SET ROLE service_role; SELECT id FROM public.claim_outreach_messages(10, 300);" > "$WORK/claims.$w" &
done
wait
total=$(cat "$WORK"/claims.* | grep -c .)
distinct=$(cat "$WORK"/claims.* | sort -u | grep -c .)
processing=$("${PSQL[@]}" -d outreach_outbox -c "SELECT count(*) FROM public.outreach_messages WHERE status = 'processing' AND idempotency_key LIKE 'apex:welcome:v1:user:par%'")
if [ "$total" != 60 ] || [ "$distinct" != 60 ] || [ "$processing" != 60 ]; then
  echo "parallel claims: total=$total distinct=$distinct processing=$processing (expected 60 each)" >&2
  exit 1
fi
echo "parallel claims: 6 workers took 60 rows with no overlap"
