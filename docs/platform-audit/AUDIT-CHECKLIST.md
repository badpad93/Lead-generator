# Platform Audit — Working Checklist

Read-only diagnostic. No application code, migrations, permissions or deployments are changed.
Evidence notes from the parallel reviews are reconciled into the numbered documents in this folder.

| # | Workstream | Reviewer scope | Status |
|---|---|---|---|
| A | Routes, public access, registration funnel, SEO | proxy.ts allowlist, all page routes, public APIs, CTAs | in progress |
| B | Account types, roles, multi-role | profiles/roles, sales roles, storefront/coffee/marketplace memberships, Navbar per role | in progress |
| C | Authorization & data isolation (defensive source review) | ~485 API routes, service-role usage, RLS, crons, webhooks, token portals | in progress |
| D | Onboarding & customer journeys | signup → verify → onboarding → approval → first action, per persona; emails | in progress |
| E | Feature inventory, integrations, revenue, analytics | every domain, payment providers, cross-sell, instrumentation | in progress |
| F | Technical health | architecture, duplication, DB, tests, CI, reliability, performance | in progress |
| G | Rendered UX & design | local render of public pages (desktop + mobile), nav, dashboards, simplicity review | in progress |

## Deliverables

- [x] 00-EXECUTIVE-SUMMARY.md (incl. scorecard)
- [x] 01-PLATFORM-INVENTORY.md
- [x] 02-PUBLIC-ACCESS-AND-REGISTRATION.md
- [x] 03-ACCOUNT-TYPE-INVENTORY.md
- [x] 04-ROLE-AND-PERMISSIONS-MATRIX.md
- [x] 05-CURRENT-USER-JOURNEYS.md
- [x] 06-RECOMMENDED-USER-JOURNEYS.md
- [x] 07-DASHBOARD-AND-NAVIGATION-DESIGN.md
- [x] 08-ONBOARDING-REDESIGN.md
- [x] 09-ACCESS-CONTROL-AND-DATA-ISOLATION.md
- [x] 10-PRODUCT-SIMPLICITY-REVIEW.md
- [x] 11-FIRST-PRINCIPLES-REVIEW.md
- [x] 12-REVENUE-AND-CONVERSION.md
- [x] 13-TECHNICAL-HEALTH.md
- [x] 14-IMPLEMENTATION-ROADMAP.md (incl. per-phase Claude Code prompts)
- [x] 15-TESTING-AND-ACCEPTANCE-CRITERIA.md
- [x] 16-DECISIONS-REQUIRED.md
- [x] 17-MASTER-ISSUE-REGISTER.md

## Verification limits (known up front)

- No production access and no real Supabase project: data-backed screens cannot be exercised end to end.
- No synthetic test accounts or seeded local database exist in this environment, so signed-in flows are assessed from source, not observed.
- No analytics dashboards or business metrics were available; no performance numbers are invented.
