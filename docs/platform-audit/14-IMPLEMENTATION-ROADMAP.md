# 14 — Implementation Roadmap

**Ground rules for every phase:**
- Preserve every existing account, order, invoice, payment, agreement, commission and relationship.
- No rewrite.
- Every schema change is an additive migration first, with backfill and verification. Destructive steps come only after a release cycle of dual-running.
- Every phase ships behind feature flags where it changes UX, so it can be turned off.

**Effort** is in engineer-weeks for one experienced full-stack engineer. These are planning estimates, not commitments.

## Phase order and why it differs from the brief

```mermaid
flowchart LR
  P0[Phase 0<br/>Emergency security<br/>days] --> P1[Phase 1<br/>Foundations + quick wins<br/>3–4 wk]
  P1 --> P2[Phase 2<br/>Public site + registration<br/>3–4 wk]
  P1 --> P3[Phase 3<br/>Account architecture<br/>4–6 wk]
  P2 --> P4
  P3 --> P4[Phase 4<br/>Workspace shells + nav<br/>4–6 wk]
  P4 --> P5[Phase 5<br/>Workspace onboarding<br/>3–4 wk]
  P5 --> P6[Phase 6<br/>Journey + commerce consolidation<br/>6–8 wk]
  P6 --> P7[Phase 7<br/>Automation + revenue<br/>4–6 wk]
  P8[Phase 8 — Testing, migration, rollout<br/>continuous from Phase 1]
```

- **A new Phase 0** exists because SEC-01 through SEC-07 make any other work pointless until they're closed.
- **Phase 1 adds foundations** (types, a rebuildable schema, observability, test harness). Everything after it changes authorization and the schema, so these come first.
- **Testing (the brief's Phase 8) runs continuously** from Phase 1, not at the end.
- Phases 2 and 3 can run in parallel with two engineers.

---

## Phase 0: Emergency security (P0)

| | |
|---|---|
| **Objectives** | Close confirmed critical holes without changing UX |
| **Tasks** | SEC-01 signup role allowlist · SEC-02 drop the PUBLIC `profiles` policy + privileged-column trigger · SEC-03 column allowlist on operator APIs + stop returning payout fields everywhere · SEC-04 QuickBooks OAuth state + admin session · SEC-05 remove `x-user-id` trust · SEC-08 safe redirect helper · SEC-09/10/11 role-change allowlist, admin-only staff creation, delete legacy `/api/auth/signup` · SEC-13 fail-closed webhooks · SEC-18 fail-closed crons · DEP-01 upgrade next/jspdf. **Owner:** revoke the Yelp key (SEC-07); run the read-only SQL checks in 09 §8; D1 legal review |
| **Files** | `src/app/api/auth/signup-email/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/signup/route.ts`, `src/app/api/operators/**`, `src/app/api/quickbooks/oauth/**`, `src/app/api/reviews/route.ts`, `src/app/api/requests/[id]/route.ts`, `src/app/login/LoginClient.tsx`, `src/app/auth/callback/CallbackClient.tsx`, `src/lib/auth.ts`, `src/app/api/sales/users/route.ts`, `src/app/api/webhooks/{paypal,esign}`, `src/lib/pandadoc.ts`, `src/app/api/cron/**`, new migration(s), `package.json` |
| **Dependencies** | None |
| **Effort** | 3–5 days |
| **Business value** | Removes platform-takeover and data-exposure risk |
| **Risks** | Dropping the policy could break a client-side write that relied on it → grep for browser `supabase.from("profiles").update` first and move it server-side |
| **Customer impact** | None visible. Users who set themselves to `locator`/`placement_partner` keep their current role (no retroactive change) until admins review |
| **Testing** | Unit tests for each fix; migration posture test for `profiles`; manual test of signup, login, OAuth, QuickBooks reconnect in preview |
| **Acceptance** | Every SEC item's acceptance criterion in 17 passes; `pnpm audit --audit-level high` clean |
| **Migration** | Additive policy/trigger migration; verify on a preview branch DB; apply to production in the SQL editor with before/after `pg_policies` snapshots |
| **Rollback** | Each fix is an independent commit; the migration has a written down-script that restores the prior policy (do not use it unless something breaks) |

**Claude Code prompt — Phase 0**
```
Read docs/platform-audit/09-ACCESS-CONTROL-AND-DATA-ISOLATION.md and the P0 table in
docs/platform-audit/17-MASTER-ISSUE-REGISTER.md. Implement Phase 0 of
docs/platform-audit/14-IMPLEMENTATION-ROADMAP.md on a new branch, one commit per issue ID
(SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-08, SEC-09, SEC-10, SEC-11, SEC-13, SEC-18, DEP-01).

Constraints:
- Do not change any UX or copy. Do not change roles of existing users.
- SEC-01/SEC-09: introduce src/lib/auth/selfServiceRoles.ts with an explicit allowlist
  (operator, locator, location_manager) and use it in signup-email, auth/me GET auto-create,
  auth/me PATCH, OAuth callback and complete-profile. Never read role from user_metadata.
- SEC-02: write a new migration that drops policy service_role_full_access_profiles and the same
  unscoped pattern on location_agreements, non_circumvention_agreements, time_entries; adds
  owner-scoped SELECT/UPDATE on profiles; adds a BEFORE UPDATE trigger rejecting changes to role,
  locator_status, coffee_*, featured, verified, stripe_*, payout_* unless current_user is
  service_role. Before writing it, grep the browser code for direct supabase writes to these
  tables and move any to API routes. Add a migration-posture test like
  src/lib/commerce/dbPosture.test.ts asserting no PUBLIC FOR ALL USING (true) policy exists.
  Do NOT apply migrations to any live database.
- SEC-03: replace select("*") in src/app/api/operators/** with an explicit public column
  allowlist (model it on src/app/api/machine-listings publicShape.ts). Grep every route that
  selects from profiles and make sure no payout_* or stripe_* column can reach a non-owner.
- SEC-04: store the OAuth state in an httpOnly, SameSite=Lax cookie bound to the admin session
  in the start route; on callback require getAdminUserId, verify state, and refuse to replace an
  existing connection whose realm differs unless an explicit ?confirm_replace=1 came from the
  admin UI.
- SEC-08: add src/lib/safeRedirect.ts (accept only same-origin relative paths starting with a
  single "/", reject "//", "\\", and any scheme) and use it in LoginClient, CallbackClient,
  storeRedirectAfterLogin and SignupClient. Unit-test it.
- SEC-13/SEC-18: fail closed when the secret env var is missing; PandaDoc: HMAC-SHA256 of the raw
  body with crypto.timingSafeEqual; cron secret only via the Authorization header.
- DEP-01: upgrade next to >=16.4.5 and jspdf to a version whose dompurify is >=3.5.0.
- Add tests for every fix (401/403 paths included). Run pnpm check; all must pass.
- Do not print or commit secrets. Do not touch legacy/ (the owner will revoke the key first).
Finish with a summary listing each issue ID, the commit, and the test that proves it.
```

---

## Phase 1: Foundations and quick wins (P0/P1)

| | |
|---|---|
| **Objectives** | Make the codebase safe to change: reproducible schema, typed DB access, observability, real tests, RLS backstop. Ship zero-risk quick wins |
| **Tasks** | **Foundations:** TEC-01 baseline migration from production schema + Supabase CLI config; TEC-02 generated types + typed admin client; SEC-06 RLS deny-by-default on all tables + REVOKE for service-only tables + posture test; OPS-01 error tracking + alerting on cron/webhook/email failures; TEC-05 include `.tsx` tests, Playwright e2e smoke harness against a seeded local Supabase with synthetic fixtures; ANA-01 `track()` + `analytics_events` + first/last-touch capture; SEC-07 delete `legacy/` + history purge (after revocation); TEC-08 lint ratchet. **Quick wins:** REG-04 remove the Employee chip and Sales Rep field; REG-06 fix token-portal allowlist + `noindex`; REG-07 fix the welcome email / CRM lead; ONB-01 locator fixes; ONB-05 stop auto-listing; ONB-06 financing 409; ONB-07 `listUsers` lookup; REV-02 remove the Featured CTAs; REV-01 per D6; TXN-01 block money fields in order PATCH; TXN-02 smart-cooler payment webhook; UX-02 remove the floating button; UX-03 remove placeholder copy and second brand; UX-04 contrast token + form labels + skip link; SEC-12 `assertCanAccess` on sales detail routes; SEC-14/15/16 public API shapes, private buckets, intake upload token |
| **Files** | `supabase/` (new baseline, `config.toml`), `src/lib/supabaseAdmin.ts`, `src/lib/database.types.ts` (generated), `vitest.config.mts`, `e2e/` (new), `src/lib/analytics.ts`, `src/app/layout.tsx`, `src/proxy.ts` (allowlist only), files named in each issue |
| **Dependencies** | Phase 0 |
| **Effort** | 3–4 weeks |
| **Business value** | Every later phase becomes faster and safer; immediate trust and conversion fixes; measurement starts (a baseline before redesign) |
| **Risks** | The RLS backstop can break any browser-side query → inventory browser `supabase.from(...)` usage first, add explicit policies for each; roll out per table group |
| **Customer impact** | Small visible improvements (fixed links, lighter signup role choice, no floating button, readable buttons) |
| **Testing** | Posture tests (RLS, auth coverage of every `route.ts`); e2e smoke for the 5 core journeys; snapshot of key pages |
| **Acceptance** | Fresh DB from migrations has zero diff to production schema; build fails on an unknown column; every table passes the RLS posture test; alerts fire on a forced failure; quick-win acceptance criteria in 17 pass |
| **Migration** | Baseline is generated, not hand-written; existing migration files are archived, not deleted; RLS enabled per table group with a verification query |
| **Rollback** | RLS per table group can be reverted by migration; quick wins are independent commits/flags |

**Claude Code prompt — Phase 1**
```
Read docs/platform-audit/13-TECHNICAL-HEALTH.md, 15-TESTING-AND-ACCEPTANCE-CRITERIA.md and the
Phase 1 section of 14-IMPLEMENTATION-ROADMAP.md. Phase 0 is merged. Work on a new branch in
small PRs, in this order:

1. Test harness: change vitest include to src/**/*.test.{ts,tsx} and fix any failures; add a
   Playwright e2e project (e2e/) that runs against a local Supabase started with the Supabase CLI,
   seeded ONLY with synthetic fixtures (e2e/fixtures/*.sql: one user per account type, sample
   listings/orders). Never point tests at a remote project. Add an auth-coverage test that parses
   every src/app/api/**/route.ts and fails unless it calls an approved auth helper or is listed in
   src/lib/publicApi.ts with a one-line justification.
2. Schema: add supabase/config.toml and a baseline migration. I (the owner) will provide a
   schema-only dump from production in supabase/baseline/prod_schema.sql; if it's not present,
   stop and ask. Move existing migrations to supabase/migrations_archive/ untouched. Prove a fresh
   local DB from migrations matches the dump (supabase db diff).
3. Types: generate src/lib/database.types.ts, type supabaseAdmin and the browser client, and fix
   resulting type errors without changing behavior (open questions → TODO list in the PR body).
4. RLS backstop: migration enabling RLS on every public table lacking it, REVOKE ALL FROM anon,
   authenticated on service-role-only tables, explicit policies for any table the browser client
   reads (grep first). Add a posture test asserting every table has RLS and no PUBLIC USING(true).
5. Observability: add error tracking (ask me which provider before installing), wrap crons,
   webhooks and email sends so failures are reported; replace `void sendX()` with after().
6. Analytics: implement track() (server + client) writing to a new analytics_events table and
   first/last-touch cookie capture copied to the profile at signup, per 12-REVENUE-AND-CONVERSION.md §6.
   Instrument signup_started/completed, email_verified, checkout_started, payment_succeeded.
7. Quick wins, one commit each, IDs from 17-MASTER-ISSUE-REGISTER.md: REG-04, REG-06, REG-07,
   ONB-01, ONB-05, ONB-06, ONB-07, REV-02, TXN-01, TXN-02, UX-02, UX-03, UX-04, SEC-12, SEC-14,
   SEC-15, SEC-16, TEC-08. REV-01 per decision D6 in 16-DECISIONS-REQUIRED.md (ask if D6 is undecided).
Do not delete legacy/ until I confirm the key is revoked. Do not apply migrations to production.
pnpm check and the e2e smoke suite must pass on every PR.
```

---

## Phase 2: Public website and registration (P1)

| | |
|---|---|
| **Objectives** | Make account creation the primary conversion; open the advertising; preserve intent |
| **Tasks** | REG-01 new homepage with "What brings you here?" (6 intents → 6 public landing pages); REG-02 ungate marketing pages and add **public teaser** pages for locations, operators, routes per D2; REG-03 5-field Step 1 + intent Step 2 + progress; remove the global address gate (replace with per-action requirements); REG-05 server-stored `return_to` + `intent`, unified param, verification link signs in; value-wall component used by every gated CTA with context ("Sign in to see 43 locations near you"); REG-08 canonicals, sitemap, titles, Product schema, `noindex` on token pages; REG-09 guest checkouts create claimable provisional accounts; UX-01 one "Get locations" and one "Get vending" flow; D13 brand pass; D19/D20 visibility rules |
| **Files** | `src/app/page.tsx`, `src/app/HomePageClient.tsx` (replace), new `src/app/(marketing)/*` route group, `src/proxy.ts` (allowlist + remove contact gate), `src/app/signup/*`, `src/app/login/*`, `src/app/verify-email/*`, `src/lib/emailVerification.ts`, `src/app/auth/callback/*`, `src/app/layout.tsx`, `src/app/sitemap.ts`, `src/app/components/Navbar.tsx` (public variant), `Footer.tsx`, `src/app/request-location`, `src/app/locators` |
| **Dependencies** | Phase 1 (analytics baseline, SEC-14 public shapes, e2e harness); D2, D13, D19, D20 |
| **Effort** | 3–4 weeks |
| **Business value** | Acquisition + SEO + registration conversion |
| **Risks** | Removing the address gate could expose flows that assumed an address → add requirement checks at each such action first (checkout, location request, listing publish) |
| **Customer impact** | Existing users: lighter login, no forced address page. New visitors: entirely new front door |
| **Testing** | E2E: each of the 6 intents from homepage → signup → verify → lands on the intended page; SEO checks (canonical, sitemap 200s); Lighthouse/axe on public pages |
| **Acceptance** | Step 1 ≤ 5 inputs; every public link 200; intent preserved in e2e for email + Google; no placeholder or off-brand copy; axe 0 serious |
| **Migration** | None destructive; profile completeness fields kept, just not forced |
| **Rollback** | Homepage and new signup behind flags; old signup retained for one release |

**Claude Code prompt — Phase 2**
```
Read docs/platform-audit/02-PUBLIC-ACCESS-AND-REGISTRATION.md, 06-RECOMMENDED-USER-JOURNEYS.md
§2, 07-DASHBOARD-AND-NAVIGATION-DESIGN.md §3, 10-PRODUCT-SIMPLICITY-REVIEW.md, and decisions
D2, D13, D19, D20 in 16-DECISIONS-REQUIRED.md (stop and ask if any is undecided). Phases 0–1 are
merged. Implement Phase 2 behind the flags marketing.newHome and auth.newSignup:

- New homepage (platform story + "What brings you here?" 6-card picker) and six public landing
  pages under a (marketing) route group, each with ONE CTA linking to /signup?intent=<x>&return_to=<path>.
  Keep /smart-coolers as a product page. Only real, sourced numbers (ask me for them; otherwise omit).
- Public teaser pages for locations, operators and routes using the allowlisted public API shapes
  from Phase 1; gated CTAs open a shared <ValueWall intent=… returnTo=…> component.
- Signup Step 1 = first name, last name, email, password, Continue with Google/Microsoft. Step 2 =
  intent picker (pre-selected from ?intent). Store intent + return_to server-side
  (pending_signups table keyed by user id) so it survives OAuth and email verification. Make the
  verification link create a session and continue to return_to via src/lib/safeRedirect.ts.
  Unify `next` and `redirect` into return_to everywhere.
- Remove the proxy contact-on-file gate; add explicit requirement checks (address/phone) only at
  checkout, location request, listing publish, financing. Grep for every place that assumes a
  complete address and handle it.
- SEO: per-page canonicals, sitemap of public 200 URLs only, fix doubled titles, Product JSON-LD
  on equipment pages, noindex on token portals.
- Guest checkouts create a provisional account with the org kind implied by the purchase and
  send a claim link; no buyer defaults to role operator.
- Track every CTA and funnel step with track().
Write Playwright tests for all six intents (email and Google stub) proving the user lands on
return_to after verification. pnpm check + e2e must pass. Do not modify account data.
```

---

## Phase 3: Account architecture and permissions (P1)

| | |
|---|---|
| **Objectives** | Replace the overloaded `role` with identity + organizations + memberships + enrollments + entitlements + staff roles; one authorization layer |
| **Tasks** | ACC-01 tables `organizations`, `org_members`, `org_relationships`, `program_enrollments`, `entitlements` (extend `account_entitlements`), `staff_roles`, `audit_log`; backfill from current data (03 §9 mapping); `getActor()` + `can()`; migrate the ~142 role checks and 7+ helpers behind them, keeping `profiles.role` as a read-only derived field during transition; ACC-02 locator unification; ACC-03 business org kind; delete ADMIN_EMAILS after backfill; D12 dual control on payouts; D8 decision |
| **Files** | New migrations; `src/lib/auth/actor.ts`, `src/lib/auth/policy.ts`; every auth helper in `src/lib/*Auth.ts`, `src/lib/workflows/permissions.ts`, `src/lib/storefrontAuthContext.ts`, `src/lib/marketplaceTeam.ts`; ~80 files with role checks |
| **Dependencies** | Phase 1 (types, posture tests, e2e); D4, D14 |
| **Effort** | 4–6 weeks |
| **Business value** | Unblocks segmentation, multi-role, delegated access, staff departments |
| **Risks** | Highest-risk phase: authorization regressions → dual-run `getActor` decisions against legacy checks in shadow mode, logging mismatches for a week before switching |
| **Customer impact** | None visible if done right |
| **Testing** | Permission matrix tests generated from 04 (every role × action × scope); shadow-mode mismatch log must be empty for 7 days |
| **Acceptance** | All authorization flows through `can()`; auth-coverage test passes; backfill verification queries reconcile 100% of profiles; no `role ===` outside the policy module |
| **Migration** | Additive tables → backfill → shadow mode → switch → (next release) drop old columns |
| **Rollback** | A flag switches decisions back to the legacy helpers during shadow/switch weeks |

**Claude Code prompt — Phase 3**
```
Read docs/platform-audit/03-ACCOUNT-TYPE-INVENTORY.md, 04-ROLE-AND-PERMISSIONS-MATRIX.md,
09-ACCESS-CONTROL-AND-DATA-ISOLATION.md §7, and decisions D4, D12, D14. Phases 0–2 are merged.

1. Write additive migrations for organizations(kind), org_members(role), org_relationships,
   program_enrollments(program, status, reason, reviewed_by…), entitlements (extend
   account_entitlements with org_id and keys), staff_roles(role, market_id), audit_log.
2. Write an idempotent backfill script following the mapping table in 03 §9 and 04 §3. It must
   produce a reconciliation report (counts per old role → new structure, unmapped rows). Run it
   only against the local synthetic DB; for production produce the SQL and a dry-run report for me
   to review. Do not run against production.
3. Implement src/lib/auth/actor.ts (getActor: profile, staffRoles, activeOrg resolved server-side
   from a validated cookie + membership check, orgRole, entitlements) and src/lib/auth/policy.ts
   (can(actor, action, resource) implementing the target matrices in 04 §4–§5, list and detail
   scoping identical).
4. Shadow mode: in every existing auth helper, also compute the new decision and log mismatches
   (no PII) behind flag auth.shadow. Then migrate call sites helper by helper; delete each legacy
   helper once its call sites are gone. Replace ADMIN_EMAILS with staff_roles after backfill.
5. Generate permission tests from 04 for every staff role and workspace role × action × scope.
6. Add dual control for payout release and refunds above a configurable threshold (D12).
Keep profiles.role readable (derived) until the switch release; do not drop columns in this phase.
pnpm check + e2e must pass in each PR. Summarize mismatches found in shadow mode.
```

---

## Phase 4: Workspace shells, dashboards, navigation (P1)

| | |
|---|---|
| **Objectives** | Each account type gets its own focused application |
| **Tasks** | NAV-01 app shell with workspace switcher; route groups `/op`, `/loc`, `/biz`, `/sup`, `/staff` with server-side layout guards; NAV-02 per-workspace homes (next step + status cards + activity) built from shared cards; operator new/established modes; ADM-01 staff console (review queue first, then department sections), splitting `admin/page.tsx` section by section; ADM-02 CRM grouping; UX-05 design tokens and one light app theme; UX-06 copy and glossary pass; redirects from old URLs; D11 member spend limits |
| **Files** | `src/app/(app)/{op,loc,biz,sup,staff}/**`, `src/app/components/Navbar.tsx` → `AppShell`, `src/app/dashboard/page.tsx` (retire), `src/app/admin/page.tsx` (split), `src/app/sales/layout.tsx`, `globals.css` |
| **Dependencies** | Phase 3; Phase 2 (public nav) |
| **Effort** | 4–6 weeks |
| **Business value** | Activation, retention, staff efficiency |
| **Risks** | Broken bookmarks → permanent redirects map; staff retraining |
| **Customer impact** | High and positive; announce with a short "what's new" |
| **Testing** | E2E per workspace: login lands in the right home; nav shows only the workspace's items; switching cannot reach another org's data |
| **Acceptance** | ≤ 7 sidebar items per workspace; staff never land on customer pages; every old URL redirects; axe clean |
| **Migration** | None destructive |
| **Rollback** | Shell behind flag `app.workspaces`; old dashboard kept for one release |

**Claude Code prompt — Phase 4**
```
Read docs/platform-audit/07-DASHBOARD-AND-NAVIGATION-DESIGN.md and 10-PRODUCT-SIMPLICITY-REVIEW.md.
Phases 0–3 are merged (getActor/can, organizations exist). Behind flag app.workspaces:
- Build AppShell (header with workspace switcher listing only the actor's memberships + "Add a
  workspace", sidebar ≤7 items per workspace, notifications, profile menu). Active org lives in a
  validated cookie; every server layout re-checks membership via getActor and 404s otherwise.
- Create route groups (app)/op, (app)/loc, (app)/biz, (app)/sup, (app)/staff with server layout
  guards. Move existing pages into the right group without changing their logic; add permanent
  redirects from every old path (generate the map and include it in the PR).
- Per-workspace homes: NextStepCard (server-computed), 3–4 StatusCards, RecentActivity, built
  from shared components. Operator home switches layout on org.stage (new|established).
- Staff console: build the Review queue first (pending enrollments, countersignatures, financing),
  then split src/app/admin/page.tsx one section at a time into /staff/<section> pages. Group the
  CRM sidebar (Sell / Team / Hiring / Settings) and fix sales_manager levels.
- Design tokens: one AA-compliant primary green, light app theme; add a lint rule rejecting raw
  green-*/emerald-* classes in app routes. Apply the glossary in 07 §2 (principle 6).
E2E: each synthetic user lands in the correct home, sees only its nav, and cannot access another
org's records by URL. pnpm check + e2e must pass.
```

---

## Phase 5: Workspace-specific onboarding (P1)

| | |
|---|---|
| **Objectives** | The shortest path to first value per workspace; progressive profiling; reliable approvals |
| **Tasks** | Step-3 questions per workspace (08 §3); onboarding checklist component; unified enrollment engine + notification matrix + review SLA (08 §5); lifecycle reminder engine (ONB-02); "Add a workspace" flow; ONB-03 supplier; ONB-04 storefront request-access + prefilled invites + confirm-before-link (D18); D5 locator verification; D16 coffee agreement inline; contractor/payroll prefill; magic-link staff invites (SEC-19) |
| **Dependencies** | Phase 4 |
| **Effort** | 3–4 weeks |
| **Business value** | Activation and approval throughput |
| **Testing** | E2E per workspace to first meaningful action; reminder scheduler tests (idempotency, locking) |
| **Acceptance** | Time to first meaningful action measurable per workspace; no field asked twice across a journey; every enrollment transition emails with reason |
| **Migration** | Backfill enrollments from legacy status columns (Phase 3 tables) |
| **Rollback** | Per-workspace flags |

**Claude Code prompt — Phase 5**
```
Read docs/platform-audit/08-ONBOARDING-REDESIGN.md, 06-RECOMMENDED-USER-JOURNEYS.md §3–§4 and
decisions D5, D16, D18. Phases 0–4 are merged. Implement:
- Step-3 question screens per workspace and an OnboardingChecklist driven by server-computed
  requirements (the same function the server uses to enforce them).
- Enrollment engine on program_enrollments with statuses draft|submitted|changes_requested|
  approved|rejected|suspended, reason, field-level comments, staff review-queue integration, and
  the notification matrix in 08 §5 (one templated email per transition, one brand).
- lifecycle_reminders table + one idempotent cron (due_at <= now() and not sent, row lock,
  per-user rate limit) replacing exact-window logic; migrate verification, invite-expiry,
  abandoned-draft and coffee reorder reminders to it; schedule the workflow due-soon job.
- "Add a workspace" from the profile menu (creates org + membership + enrollment; never a new account).
- Storefront: request-access for walk-ins, prefilled invite signup without re-verification,
  confirm before linking an existing account.
- Staff invites by magic link; remove plaintext credential emails.
- Prefill everywhere from existing data; add a test asserting no field is collected twice in each journey.
pnpm check + e2e (one test per workspace to first meaningful action) must pass.
```

---

## Phase 6: Customer journey and commerce consolidation (P2)

| | |
|---|---|
| **Objectives** | One catalog, one checkout, one agreement engine, one ledger direction; contextual cross-sell |
| **Tasks** | REV-04/05 unified catalog (smart coolers + brands + machine listings) and checkout service with on-site confirmation per D3; REV-03 + D4 location model consolidation; REV-06 standing coffee orders; cross-sell slots (12 §5); FUT-03 remove Pipelines/PayPal/PandaDoc after migrating open items; FUT-04 agreement engine; TEC-03 pagination/aggregation/indexes; TEC-06 error mapping |
| **Dependencies** | Phases 3–5; D3, D4 |
| **Effort** | 6–8 weeks |
| **Business value** | Conversion, AOV, recurring revenue, lower maintenance |
| **Risks** | Payment-path regressions → run old and new checkouts side by side per product line; reconcile against QuickBooks daily |
| **Testing** | E2E purchase per product line (QuickBooks sandbox only); reconciliation tests |
| **Acceptance** | One checkout service; same product = same price everywhere; every paid invoice reflected in the ledger; standing orders work |
| **Migration** | Catalog merge with ID mapping table; agreements migrated with signature provenance preserved |
| **Rollback** | Per-product-line routing flag |

**Claude Code prompt — Phase 6**
```
Read docs/platform-audit/12-REVENUE-AND-CONVERSION.md, 11-FIRST-PRINCIPLES-REVIEW.md and
decisions D3, D4. Phases 0–5 are merged. Use the QuickBooks SANDBOX only; never call production
payment APIs. Implement in this order, each behind a per-product-line flag:
1. Unified equipment catalog: a products table (with source: smart_cooler|brand|manufacturer
   listing) plus an id-mapping table; migrate data with a reconciliation report; one fee policy per D3.
2. CheckoutService with product-line adapters (equipment, coffee, location services, leads),
   one QuickBooks invoice builder, webhook-driven payment confirmation into the ledger for every
   line, and an on-site confirmation page with one tracked contextual cross-sell slot (12 §5).
   Route each product line to it one at a time; keep the old route until reconciliation is clean.
3. Locations: implement the D4 model; publish request-location intakes to the marketplace on intake.
4. Coffee standing orders (frequency, next date, skip/pause) generating orders via the reminder engine.
5. Migrate open pipeline items to deals → orders, then remove Pipelines, PayPal and PandaDoc code.
6. One agreement engine; migrate existing signatures preserving signer, timestamp, IP and document hash.
7. Pagination + DB-side aggregation for every staff list/dashboard; add FK indexes flagged in 13.
pnpm check + e2e purchase tests per product line must pass.
```

---

## Phase 7: Automation and revenue optimization (P2/P3)

| | |
|---|---|
| **Objectives** | Compounding growth with little manual work |
| **Tasks** | Funnel dashboards from `analytics_events`; ad-spend import for CAC; LTV by workspace; recommendation rules (location matches, reorder prediction); FUT-07 seats and multi-site; FUT-01 payroll removal (D9); FUT-05 single payout rail + unified ledger; SEC-17 rate limiting at scale; TEC-07 cents migration; win-back and inactivity emails |
| **Dependencies** | Phase 6; ANA-01 data accumulating since Phase 1 |
| **Effort** | 4–6 weeks, then ongoing |
| **Acceptance** | Every core funnel in 12 §6 reported weekly; payouts on one rail; payroll data removed from the platform DB |
| **Rollback** | Feature flags; payout rail switch per payee cohort |

**Claude Code prompt — Phase 7**
```
Read docs/platform-audit/12-REVENUE-AND-CONVERSION.md §5–§6 and decision D9. Phases 0–6 are merged.
- Build staff funnel dashboards from analytics_events for the six core funnels, plus revenue per
  workspace from payment_succeeded and first-touch attribution; add a CSV import for ad spend to
  compute CAC; compute LTV cohorts by workspace.
- Rules-based recommendations: location matches for operators (radius, machine types), reorder
  predictions for coffee (median interval), surfaced as NextStepCard items; track impressions/clicks.
- Org seats and multi-site assignment with per-member spend limits (D11).
- Payout consolidation to Dwolla with a unified ledger; migrate QuickBooks-bill payouts cohort by cohort.
- If D9 = move out: export payroll data for the chosen provider (encrypted, to the owner only),
  then remove payroll routes, tables and env vars in a final migration after owner confirmation.
- Integer-cents migration for remaining numeric dollar columns with dual-write and verification.
pnpm check + e2e must pass. Never touch production data without an owner-approved runbook.
```

---

## Phase 8: Testing, migration and rollout (continuous)

Runs alongside every phase. Details in **15**.
- Synthetic-fixture e2e suite grows each phase.
- Shadow modes for authorization and checkout.
- Feature flags for every UX change, rolled out internal → 10% → 100%.
- Weekly reconciliation (payments vs QuickBooks, orgs vs profiles).
- A written rollback for every migration.
- A "what's new" note to customers at Phase 2 and Phase 4.

**Claude Code prompt — Phase 8 (run at the end of each phase)**
```
Read docs/platform-audit/15-TESTING-AND-ACCEPTANCE-CRITERIA.md. For the phase just completed:
verify every acceptance criterion listed for it in 14-IMPLEMENTATION-ROADMAP.md and the related
issue IDs in 17-MASTER-ISSUE-REGISTER.md, running pnpm check, the e2e suite and the posture
tests. Produce docs/platform-audit/phase-<n>-signoff.md listing each criterion as PASS/FAIL with
evidence (test name, command output excerpt), any regressions, the rollout plan (flag stages),
and the rollback steps. Do not change application code in this task except to add missing tests.
```

## Total

Roughly **27–38 engineer-weeks** across Phases 0–7: about 6–9 months for one engineer, or 3–5 months for two working Phases 2/3 and later streams in parallel. **Phase 0 should start immediately.**
