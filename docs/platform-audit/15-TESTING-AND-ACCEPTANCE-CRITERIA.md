# 15 — Testing and Acceptance Criteria

## 1. Test strategy

| Layer | Today | Target | Tooling |
|---|---|---|---|
| Unit | 107 files / 1,011 tests, mocked Supabase; 3 `.tsx` files never run | Keep; include `.tsx`; add authz, payouts, reconciliation, workflows service | Vitest |
| **Posture** (static/DB) | Commerce, assistant and business-plan modules only | Every table: RLS on, no PUBLIC `USING(true)`; every `route.ts`: approved auth helper or listed in `publicApi.ts`; no `role ===` outside the policy module; no raw `error.message` responses | Vitest + SQL against local DB |
| Permission matrix | ~5 files assert 401/403 | Generated from 04: every staff role and workspace role × action × scope, for list **and** detail routes | Vitest against local Supabase |
| Integration | None | Route handlers against a local Supabase with synthetic fixtures | Supabase CLI + Vitest |
| **E2E** | None | Core journeys (§3) on desktop + mobile viewports | Playwright, `--trace off` by default |
| Accessibility | None | axe on every public page and each workspace home; 0 serious/critical | `@axe-core/playwright` |
| Performance | None | Lighthouse budgets on public pages (LCP, CLS, JS size) | Lighthouse CI |
| Payments | None | QuickBooks **sandbox** only: invoice → webhook → ledger, per product line | Playwright + sandbox |
| Migration | None | Fresh DB from migrations == production schema (diff); backfill reconciliation reports | Supabase CLI |

**Safety rules for all tests:**
- Synthetic data only.
- Local or sandbox services only.
- No real emails: Resend is stubbed or uses a test key with a sink domain.
- No production URLs or keys in CI.
- Webhook tests use fixture signatures.

## 2. Synthetic fixture set

One user per account type: new operator, established operator, locator (pending / approved / rejected), business (coffee customer), storefront owner + storefront customer, supplier (draft / submitted / approved), and each staff role (sales, sales_manager, market_leader, director_of_sales, finance, ops, support, admin).

Plus sample records: listings, requests, orders, invoices, payouts, agreements across two organizations of each kind, for isolation tests.

## 3. Core e2e journeys (must stay green from Phase 2 on)

| # | Journey | Pass condition |
|---|---|---|
| J1 | Visitor → "View available locations" teaser → value wall → signup (email) → verify → **lands on the same locations page** | URL equals return_to; `signup_completed` and `email_verified` events recorded |
| J2 | Same as J1 with Google (stubbed) | Same |
| J3 | New operator → launch plan → financing pre-qual → equipment checkout (sandbox) → confirmation → cross-sell slot shown | Invoice in sandbox; ledger row after webhook fixture; `crosssell_impression` |
| J4 | Locator → browse operator requests → start submission → agreement → submit → staff approves → payout setup requested | Enrollment transitions + emails to the sink |
| J5 | Business → coffee first order → standing order created → reorder reminder scheduled | Order + reminder rows |
| J6 | Storefront customer invite → signup (no re-verification) → order from the operator's page | Customer bound via org relationship |
| J7 | Supplier → application with draft listing → changes requested (reason visible) → resubmit → approved | Reason rendered; emails sent |
| J8 | Isolation: user of org A tries org B's records via URL, API and workspace switch | 404/403 everywhere |
| J9 | Sales rep A tries rep B's order detail and process endpoint | 403 |
| J10 | Anonymous user hits every public API | Responses match the teaser schemas exactly (snapshot) |

## 4. Acceptance criteria by objective

### Registration
- Step 1 has ≤ 5 inputs. No phone or address before an action requires it.
- Intent is preserved for email and OAuth signups in J1 and J2.
- Every public navigation and footer link returns 200 to an anonymous user.
- No placeholder copy and no off-brand names on public pages.
- Sitemap contains only 200 URLs; canonicals are self-referencing.

### Segmentation
- Each workspace shows ≤ 7 sidebar items. No item from another workspace appears.
- A user with two memberships sees exactly two workspaces in the switcher.
- Staff never land on a customer home.

### Onboarding
- Every enrollment transition sends exactly one email and shows the reason in-app.
- No field is collected twice within a journey (automated check).
- Reminders fire once per rule, even if the cron runs twice (idempotency test).

### Access control
- All posture tests pass.
- The permission-matrix suite passes for list and detail routes.
- Shadow-mode mismatch log is empty for 7 consecutive days before switching (Phase 3).
- Privileged columns can't be changed except by the service role (DB test).

### Revenue
- Every paid invoice in the sandbox is reflected in the ledger within one webhook cycle, for every product line.
- The same product shows the same price on every path.
- Every core funnel in 12 §6 can be queried end to end from `analytics_events`.

### Reliability
- A forced failure in a cron, a webhook and an email send each produces an alert.
- No API returns a raw database error message (posture test).

## 5. Rollout and verification per release

1. Preview deployment with a preview database seeded from fixtures. The full suite runs in CI.
2. Internal flag stage (staff accounts only) for 2–3 days, watching error tracking and the shadow logs.
3. 10% of new signups (UX flags), then 100%.
4. Weekly reconciliation: payments vs QuickBooks; orgs and memberships vs profiles; enrollments vs legacy statuses.
5. A written rollback note for every migration, and a sign-off document per phase (14, Phase 8 prompt).
