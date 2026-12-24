# 13 — Technical Health

**Checks run (VERIFIED, all local and non-destructive):**
- `pnpm typecheck`: pass.
- `pnpm lint:strict`: pass, but only because 1,798 violations are suppressed.
- `pnpm test`: 107 files / 1,011 tests pass.
- `pnpm preflight` build: pass with placeholder env vars.
- `pnpm audit --prod`: 16 advisories (1 high, 10 moderate, 5 low).

Public pages were also rendered locally for the UX review (see 10).

**Not run:** e2e tests (none exist), accessibility or performance tooling against a data-backed environment (none available), anything touching production.

## 1. Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16.4.2 App Router, React 19.3, TypeScript 5.9, Tailwind 4 |
| Data / auth / files | Supabase (Postgres, Auth, Storage, Realtime) via `@supabase/ssr` + `supabase-js` |
| Hosting | Vercel, 6 Vercel Cron jobs (`vercel.json`) |
| Validation | zod 4, used by only 56 of 276 JSON-body routes |
| Tests / CI | Vitest (unit, mocked Supabase); GitHub Actions: audit, lint, typecheck, test, build; CodeQL; dependency review |
| Integrations | Resend (email), Twilio (SMS), QuickBooks Online (the **only** customer-payment rail), PayPal (sales pipelines only), Dwolla + Plaid (payouts), PandaDoc + an in-house e-sign, OpenAI (assistant, flag-gated), Google Places/Maps/Sheets/Drive/OAuth, Yahoo OAuth, Hearth financing widget, Calendly. Stripe is **schema residue only** |
| Size | 192 pages, 485 API routes, ~159 lib modules, ~203k lines TS/TSX, ~189 tables over 211 migrations |

```mermaid
flowchart LR
  subgraph Browser
    P[168 of 192 pages are 'use client'<br/>fetch /api/*]
  end
  subgraph Vercel
    MW[proxy.ts<br/>getUser + profiles lookup per page request]
    API[485 routes · 7+ auth helpers]
    CRON[6 crons · 2 more unscheduled]
  end
  subgraph Supabase
    PG[(Postgres ~189 tables<br/>RLS in migrations on ~148)]
    AU[Auth]
    ST[Storage · 9 public buckets]
  end
  P --> MW --> API -->|service role in 421 routes| PG
  API --> QB[QuickBooks] & RS[Resend] & DW[Dwolla/Plaid] & PD[PandaDoc] & PP[PayPal] & OA[OpenAI] & GG[Google] & TW[Twilio]
  QB & DW & PD & PP -->|webhooks| API
```

## 2. Findings

### Security hygiene

Detail is in 09. Engineering-relevant items:
- **A credential is committed to git**: `legacy/lead gen yelp api key`. Also `legacy/leads.csv` (500 business contacts). `legacy/` is an unrelated Python scraper.
- **Vulnerable dependencies.** `next 16.4.2` has 7 moderate advisories, fixed in ≥16.4.5; the Next build itself flags it. `dompurify` (high) comes via `jspdf`. CI runs `pnpm audit --audit-level high`, so **the CI quality job should be failing on `main`** (INFERRED).
- No security headers (CSP, HSTS, frame-ancestors).
- No rate limiting or CAPTCHA on login, signup, lead forms, uploads or guest checkout. Login is proxied server-side, so Supabase sees Vercel IPs.
- About 80 staff email addresses and a personal admin allowlist are hard-coded in source.

### Database

| Finding | Evidence | Consequence |
|---|---|---|
| **The schema cannot be rebuilt from migrations** | Core tables (`profiles`, `vending_requests`, `operator_listings`, `matches`, `subscriptions`) exist only in stale `supabase/schema.sql` / `full-setup.sql` | No reliable disaster recovery, no clean staging, no migration CI |
| Mixed migration numbering | 3-digit, letter suffixes (`148b`), 8-digit dates (two files share `20250528`), 14-digit timestamps; no `supabase/config.toml` | Migrations applied by hand (INFERRED); environments can drift |
| A migration was rewritten after shipping | `147_rename_platform_take_to_dollars.sql:5` | Environments may differ |
| **No generated DB types** | `src/lib/types.ts:271-279` types 4 of ~189 tables; the service-role client is untyped | Column and schema errors surface only at runtime, in 421 routes |
| 41 tables without RLS in migrations; 4 PUBLIC `USING (true)` policies | See 09 | P0 |
| Money units mixed | ~43 integer `*_cents` vs ~61 `numeric` dollar columns. Migration 147 exists because of a 100× bug | Recurring unit bugs |
| ~220 FK columns without a leading index (heuristic) | e.g. `coffee_order_items.order_id`, `financing_applications.user_id` | Slow joins and cascades at scale |
| No transactions; hard deletes | Only 3 routes use RPC. `api/admin/dedup-leads/route.ts:44-55` updates 5 tables in a loop without error checks. 68 hard-delete routes, 151 cascading FKs, ~15 `deleted_at` references. **A real data-loss incident**: `docs/recovery/order-108-restore.md` | Partial writes; irrecoverable deletes |
| Unused schema | Stripe columns, about 8 unused tables | Noise |

### Code organization

- **Monoliths:** `admin/page.tsx` is 5,024 lines with 47 fetches. Also `manufacturer/apply` (2,592), `admin/coffee` (2,229), `sales/leads` (2,191), `dashboard/page.tsx` (1,281), `Navbar.tsx` (920).
- **Duplication:**
  - 5 checkout pages and 9 checkout endpoints, each building its own QuickBooks invoice
  - 7+ auth helpers
  - `new Resend(` in 42 files despite `lib/resendClient.ts`
  - 43 inline-HTML email builders
  - 3 brand names in customer email ("Vending Connector", "Vendera", "VendHub")
  - two e-sign systems; more than 7 agreement stores; 5 payout paths; 3 commission ledgers
- **Lint debt is growing:** 1,798 suppressed violations across 578 files, up from 1,621 in August despite the "do not increase" rule in `CONTRIBUTING.md`. 140 are `react-hooks/set-state-in-effect`, which are correctness risks, not style.
- **No route-level loading or error UI:** 0 `loading.tsx`, 1 root `error.tsx`, 0 `not-found.tsx`.

### Reliability and operations

- **No monitoring, alerting, error tracking or uptime checks.** Logging is 356 `console.*` calls. Failed crons, webhooks or emails are invisible.
- 449 places return raw `error.message` to clients.
- Crons:
  - `verification-reminders` fails open without `CRON_SECRET` and uses exact one-hour windows, so missed runs skip reminders and overlapping runs double-send.
  - `inventory-digest` and `workflows/due-soon` are **never scheduled**.
  - There is no locking on the 10-minute coffee sweep.
- Six fire-and-forget `void sendX()` emails with no `after()`/`waitUntil`, so they can be lost when the serverless function freezes.
- PayPal capture has no visible event-ID dedupe.
- 56 of 82 env vars are missing from `.env.example`. `env.ts` validates 3.

### Performance and scalability

- 168 of 192 pages are client components. That means waterfalls, spinner-first loading, large bundles and weak SEO.
- Only 9 route files paginate (`.range`). 81 use hard caps (`.limit(500)`), and 44 select without limits, then aggregate in JavaScript. **Dashboards will silently show wrong numbers past PostgREST's 1,000-row default** (INFERRED).
- About 71 loops with awaited queries (N+1 heuristic).
- 3-4 Supabase round trips per request before business logic (proxy `getUser` + profile lookup, then the route's own).
- **At 10×:** capped lists and totals go wrong; the admin page slows; unindexed joins degrade.
- **At 100k users:** Auth rate limits are hit through the server-side login proxy; hourly whole-table cron scans time out; email exceeds provider limits without a queue; and nobody is alerted.

### Tests and CI

- All tests are unit-level with mocked Supabase. **There are no e2e, integration-against-Postgres or migration tests.**
- `vitest.config.mts` includes only `*.test.ts`, so **three `.test.tsx` files never run** (Navbar, ModeSwitch, FinancingFab).
- Untested money and permission code: `lib/workflows/service.ts` (1,296 lines), Dwolla, PayPal, reconciliation, manufacturer payouts, checkout fees, `permissions.ts`, all marketplace, onboarding and placement routes.
- Strong areas: assistant, commerce, storefront, agreements, coffee pricing, QuickBooks. **Commerce/assistant migration-posture tests** are the pattern to spread.
- The husky pre-push hook runs the full build, which is heavy enough that people will bypass it.

### Accessibility and forms

- Login email and password inputs have no programmatic labels (`LoginClient.tsx:334-352`).
- Repo-wide: 0 `aria-invalid`, 2 `aria-describedby`, 7 live regions. Validation errors aren't announced or tied to fields.
- Client validation is HTML `required` only.

### Documentation and recovery

- **No README.** `CONTRIBUTING.md` covers quality gates only. Good feature docs exist (`workflows.md`, `storefront.md`, `proposal-flow.md`).
- Missing: architecture, data model, roles/permissions, integration runbooks, cron catalogue, on-call and backup/restore.
- **No documented backup or PITR policy.** Recovery depends on Supabase managed backups, whose configuration is unknown.

## 3. Scores (this dimension)

| Area | Score /100 | Confidence |
|---|---|---|
| Technical architecture | 42 | High |
| Performance | 45 | Medium (no live measurements) |
| Scalability | 35 | Medium |
| Reliability | 35 | High |
| Maintainability | 45 | High |
| Unit testing discipline | 60 | High |
| E2E / integration testing | 10 | High |

## 4. Verdict on "rewrite or not"

**Do not rewrite.** The stack is mainstream and appropriate. The domain logic is valuable: coffee pricing, storefronts, commerce, workflows. Newer modules show the team can build well (allowlisted public shapes, posture tests, idempotent webhooks).

The problems are foundational but incremental:
1. A broken trust root (role writes, RLS).
2. No types.
3. An unreproducible schema.
4. Fragmented authorization.
5. No observability.
6. Accumulated duplicate flows.

Each can be fixed in place, in the order given in 14.
