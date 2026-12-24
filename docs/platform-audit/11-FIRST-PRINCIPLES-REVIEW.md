# 11 — First-Principles Review

An analytical exercise using a five-step discipline: question every requirement → delete → simplify → accelerate → automate. It is not an impersonation of anyone.

## 1. Question the requirements

| Requirement as built | Question | Finding |
|---|---|---|
| Five ways to acquire a location (pay-per-lead, P2P listings, placement contracts, weekly Location Services, three intake forms) | What outcome? *An operator gets a placed location; a locator gets paid.* | One outcome, five products, three "locator" identities. **Pick two models at most** (D4) |
| Four ways to buy equipment, nine checkout endpoints, two catalogs | What outcome? *A buyer pays for a machine and it ships.* | **One catalog, one checkout** |
| More than seven agreement stores + PandaDoc | What outcome? *A signed, retrievable document bound to a transaction.* | **One agreement engine** |
| Five payout rails, three commission ledgers | What outcome? *The right party is paid the right amount, auditably.* | **One ledger, one payout rail** (Dwolla), one commission model |
| Coffee "application" | Why does it exist if it auto-approves? | **Delete it.** Enforce the agreement at the first order |
| Payroll, time clock, HR onboarding in a marketplace | Why build HR software? | **Delete.** Use a payroll provider; it removes the most sensitive data on the platform |
| A global address gate before any page | Why does browsing need a mailing address? | **Delete.** Ask at checkout |
| 12-field signup | Which fields are needed to create an identity? | Five |
| Email verification, then log in again | Why ask for the password twice? | The verification link signs you in |
| Hard-coded admin emails | Why is authority in source code? | One staff-roles table |
| Seven-plus auth helpers, ~142 inline role checks | Why seven definitions of "who can do this"? | One `getActor()` + one `can()` |
| A 5,024-line admin page | Why one page for every department? | Staff console split by department |
| Assistant, business plans, commerce quotes (~100 files, flag-off) | Is it earning its maintenance? | Go/no-go (D8). If no, archive |
| Pipelines (PayPal + PandaDoc) parallel to deals → orders | Why two CRMs? | Migrate open items; delete |
| Inventory forecasting | Is the volume there? | Pause until coffee volume justifies it |

## 2. Delete (candidate list; each needs a check that nothing is live first)

- **Code and features:**
  - `legacy/` (and purge the committed key)
  - `HomePageClient.tsx`, or rebuild it as the new homepage
  - the `/listings/new` stub
  - `/machines-for-sale` index redirect
  - `/tools/lead-generator` *or* `/sales/lead-generator` (keep one)
  - Pipelines + PayPal + PandaDoc
  - `HearthBanner.tsx`
  - the coffee application
  - legacy `/api/auth/signup`
  - Yahoo OAuth (low value, extra attack surface)
  - the "Legacy / AI mode" switch for anonymous users
- **Tables:** `financing_requests`, `machine_orders`, `machines`, `payment_allocations`, generic `subscriptions`, `sales_lead_activities`, `sales_account_merges`, `email_templates_v` v1, Stripe columns.
- **Libraries:** `permissions.ts` (unused; replace with the new policy layer), `pipelineTypes.ts`, `supabaseMiddleware.ts`, `locations/access.ts`.
- **Roles:** `requestor` (merge into business), `manufacturer_partner` (dead), `placement_partner` as a role (it is an enrollment), `employee` UI option.

## 3. Simplify what remains

| Area | From | To |
|---|---|---|
| Identity | One `role` column doing five jobs + nine side mechanisms | Profile + orgs + memberships + enrollments + entitlements + staff roles |
| Authorization | 7+ helpers, inline checks, RLS bypassed | `getActor` + `can`, RLS deny-by-default as a backstop, generated types |
| Navigation | One nav for everyone | Workspace-scoped nav (5–8 items each) |
| Dashboards | One 1,281-line dashboard with role branches | One home per workspace, built from shared cards |
| Email | 42 clients, 43 inline HTML builders, 3 brands | One notification service with templates, one brand, configured recipients |
| Checkout | 9 endpoints | One checkout service with product-line adapters; on-site confirmation |
| Money | Cents and dollars mixed | Integer cents everywhere |
| Pages | 168 client pages fetching APIs | Server components for reads; client components only where interactive |

## 4. Accelerate

- **Generated Supabase types** turn hundreds of runtime schema bugs into compile errors.
- **A rebuildable schema** (baseline migration from production + Supabase CLI) enables real staging, preview databases and migration CI.
- **E2E smoke tests** for the five core journeys let changes ship without fear.
- **Lighter pre-push hook.** Move the full build to CI so the hook isn't bypassed.

## 5. Automate (and what must stay human)

| Automate | Keep human (with tooling) |
|---|---|
| Lifecycle reminders (verify, abandon, invite expiry, reorder) | Locator, supplier and storefront approval decisions (queue + SLA) |
| Standing coffee orders and low-stock nudges | Financing decisions (lender) |
| Location request → marketplace publication on intake | Location quality review before sale |
| Payment confirmation for every product line via webhook | Refunds above a threshold; payout release above a threshold (dual control) |
| RLS / auth-coverage posture tests in CI | Role grants to staff |
| Duplicate-account detection at signup (DB lookup, not `listUsers`) | Account merges |
| Monitoring and alerting on cron, webhook and email failures | Incident response |

## 6. What breaks at 10× and 100,000 users

| Scale | Breaks first | Fix |
|---|---|---|
| 10× | Capped and unpaginated lists (only 9 routes paginate; PostgREST's 1,000-row default truncates silently); dashboards show wrong totals; the admin monolith slows; unindexed FK joins | Pagination + DB-side aggregation; indexes on FK columns |
| 10× | Duplicate-email detection and resend-verification (`listUsers()` first page only) | Query `profiles` by email |
| 100k | Supabase Auth rate limits (all logins proxied from Vercel IPs; 3–4 auth round trips per request) | Client-side sign-in; one cached actor per request |
| 100k | Hourly whole-table cron scans; email provider limits with no queue; fire-and-forget emails lost | Batched, idempotent jobs; an outbound email queue; `after()` |
| 100k | Nobody notices any of the above | Error tracking, structured logs, uptime and cron alerts |
| Any scale | Breach blast radius: payroll / TIN / bank data in the same database as a public marketplace with weak RLS | Remove payroll; tokenize bank data; RLS deny-by-default |

## 7. The simplest architecture that meets the long-term goal

**One Next.js app, one Postgres**: the current stack, kept. Inside it, four layers:
1. **Identity and workspaces:** orgs, memberships, staff roles.
2. **Programs and entitlements:** what an org may do.
3. **Shared domain services:** catalog + checkout, locations, agreements, ledger + payouts, notifications, events.
4. **Thin workspace shells:** Operator, Locator, Business, Supplier, Staff, each a route group with its own layout, navigation and home.

No microservices. No rewrite.
