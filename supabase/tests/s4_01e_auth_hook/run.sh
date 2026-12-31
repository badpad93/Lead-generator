#!/usr/bin/env bash
# S4-01E: run the Before User Created hook against the REAL Supabase Auth
# server (supabase/gotrue image) and a THROWAWAY local Postgres. Synthetic
# data only; nothing here talks to a real project.
#
# Needs: Docker, node, psql, and a disposable Postgres you can reach as a
# superuser with trust auth (PGHOST/PGPORT, default 127.0.0.1:54329).
#   bash supabase/tests/s4_01e_auth_hook/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIGRATION=../../migrations/20261230000000_s4_01e_mandatory_contact_registration.sql
export PGHOST=${PGHOST:-127.0.0.1} PGPORT=${PGPORT:-54329}
IMAGE=${GOTRUE_IMAGE:-supabase/gotrue:v2.186.0}
export JWT_SECRET=local-only-synthetic-jwt-secret-0123456789abcdef
psql_su() { psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

fresh_db() {
  psql_su -d postgres -c "DROP DATABASE IF EXISTS $1" -c "CREATE DATABASE $1" 2>/dev/null
  psql_su -d "$1" <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin LOGIN NOINHERIT CREATEROLE; END IF;
END $$;
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
ALTER ROLE supabase_auth_admin SET search_path = auth;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
SQL
  psql_su -d postgres -c "GRANT CREATE ON DATABASE $1 TO supabase_auth_admin"
}

gotrue_env() { # db disable_signup autoconfirm
  cat <<ENV
GOTRUE_DB_DRIVER=postgres
DATABASE_URL=postgres://supabase_auth_admin@${PGHOST}:${PGPORT}/$1?sslmode=disable
GOTRUE_DB_NAMESPACE=auth
API_EXTERNAL_URL=http://127.0.0.1:9999
GOTRUE_API_HOST=127.0.0.1
PORT=9999
GOTRUE_SITE_URL=http://127.0.0.1:3100
GOTRUE_URI_ALLOW_LIST=http://127.0.0.1:3100/**
GOTRUE_JWT_SECRET=${JWT_SECRET}
GOTRUE_JWT_EXP=3600
GOTRUE_JWT_AUD=authenticated
GOTRUE_JWT_ADMIN_ROLES=service_role
GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
GOTRUE_MAILER_AUTOCONFIRM=$3
GOTRUE_SMTP_HOST=127.0.0.1
GOTRUE_SMTP_PORT=2500
GOTRUE_SMTP_ADMIN_EMAIL=noreply@example.test
GOTRUE_EXTERNAL_EMAIL_ENABLED=true
GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true
GOTRUE_DISABLE_SIGNUP=$2
GOTRUE_EXTERNAL_KEYCLOAK_ENABLED=true
GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID=local-test-client
GOTRUE_EXTERNAL_KEYCLOAK_SECRET=local-test-only
GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=http://127.0.0.1:9999/callback
GOTRUE_EXTERNAL_KEYCLOAK_URL=http://127.0.0.1:9998/realms/test
GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true
GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/hook_before_user_created
GOTRUE_RATE_LIMIT_EMAIL_SENT=1000
ENV
}

run_variant() { # db variant disable_signup autoconfirm
  fresh_db "$1"
  docker run --rm --network host --env-file <(gotrue_env "$1" "$3" "$4") "$IMAGE" auth migrate >/dev/null 2>&1
  psql_su -d "$1" -f "$MIGRATION" 2>&1 | grep -v "already exists" || true
  docker rm -f s4e-gotrue >/dev/null 2>&1 || true
  docker run -d --name s4e-gotrue --network host --env-file <(gotrue_env "$1" "$3" "$4") "$IMAGE" auth >/dev/null
  for _ in $(seq 1 60); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep 0.5; done
  VARIANT="$2" PGDATABASE="$1" node auth-hook.test.mjs || STATUS=1
  docker logs s4e-gotrue > "/tmp/s4e-gotrue-$2.log" 2>&1 || true
  docker rm -f s4e-gotrue >/dev/null
}

node mock-oidc.mjs & OIDC_PID=$!
trap 'kill $OIDC_PID 2>/dev/null || true; docker rm -f s4e-gotrue >/dev/null 2>&1 || true' EXIT
sleep 0.5
STATUS=0
# Planned production setting: hook on, "Confirm email" on (autoconfirm off).
run_variant s4e_auth_hook hook false false
echo
# Optional extra control: "Allow new users to sign up" off as well.
run_variant s4e_auth_signups_off signups-off true false
echo
# Documents why "Confirm email" must stay on.
run_variant s4e_auth_autoconfirm autoconfirm-on false true
exit $STATUS
