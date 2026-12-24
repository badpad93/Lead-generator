# Phase 0A — Remediation Checklist (working)

Branch: `claude/phase-0a-remediation` (from `main` @ f76b311). Status values: Fixed and locally verified · Fixed but awaiting verification · Production action required · Partially resolved · Blocked · Unresolved.

## Baseline (before any change)
- `pnpm lint:strict` pass · `pnpm typecheck` pass · `pnpm test` 107 files / 1,011 tests pass
- `pnpm build` **fails**: Next.js 16.4.2 `SecurityFatalError` (DEP-01) — intermittent; succeeded on retry during the audit
- `pnpm audit --prod`: 16 advisories (1 high, 10 moderate, 5 low)

## Work order (highest impact first) and dependency notes

| Order | ID | Stream | Depends on | Needs production admin action |
|---|---|---|---|---|
| 1 | SEC-01 signup role allowlist | Auth | — | Review existing profiles with privileged roles |
| 2 | SEC-02 profiles PUBLIC policy | DB | browser-write inventory | Apply migration; verify `pg_policies` |
| 3 | SEC-03 bank details public | Public API | — | Legal review (D1); move bank data to processor (later) |
| 4 | SEC-04 QuickBooks OAuth | Integrations | — | Verify connected realm is the right company |
| 5 | SEC-09 / SEC-10 / SEC-11 role escalation paths | Auth | SEC-01 | Confirm owner profile has role=admin |
| 6 | SEC-05 client-header identity | API | — | — |
| 7 | SEC-06 tables without RLS | DB | SEC-02 | Apply migration; verify |
| 8 | SEC-07 committed API key | Repo | — | **Revoke key at Yelp**; history purge |
| 9 | SEC-08 open redirect | Auth UI | — | — |
| 10 | SEC-12 sales detail scoping | Sales API | — | — |
| 11 | SEC-13 webhook verification | Integrations | — | Confirm secrets set in Vercel |
| 12 | TXN-01 order money fields | Sales API | — | — |
| 13 | TXN-02 smart-cooler paid status + idempotency | Payments | — | — |
| 14 | SEC-14 public API data shapes | Public API | SEC-03 | — |
| 15 | SEC-15 private document buckets | Storage | — | Apply migration; set buckets private |
| 16 | SEC-16 anonymous intake upload | API | — | — |
| 17 | SEC-18 cron fail-closed | Ops | — | Confirm `CRON_SECRET` set |
| 18 | SEC-19 plaintext credential emails | Staff | — | — |
| 19 | TXN-03 atomic/soft delete | Data | — | Apply migration |
| 20 | OPS-01 monitoring/alerts | Ops | — | Configure alert destination |
| 21 | DEP-01 dependency upgrades | Deps | — | — |

Per-issue results: see sections below (filled in as work completes).
