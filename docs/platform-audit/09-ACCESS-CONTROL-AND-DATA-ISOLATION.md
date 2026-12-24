# 09 — Access Control and Data Isolation

**Method.** A defensive source review of `src/proxy.ts`, all 485 `route.ts` handlers (inventoried by script), the auth helpers, 211 migrations and the storage policies.
- No live system was probed.
- **CONFIRMED** means read in code or migration text, and for the starred items independently re-checked by the lead auditor.
- **NEEDS LIVE CHECK** means it depends on production database state or environment variables that are not visible from the repo.
- No exploit steps are included. Each finding states the defect and a defensive fix.

## 1. How authorization works today

```mermaid
flowchart LR
  B[Browser<br/>168 client pages] -->|fetch /api/*| P[proxy.ts]
  P -->|pages: allowlist gate,<br/>verification + contact gates| PG[Page]
  P -->|/api/*: NO auth gate<br/>only storefront-customer lock| R[485 route handlers]
  R -->|each route self-authorizes via<br/>7+ helpers reading profiles.role| H{auth helper}
  H --> SR[supabaseAdmin<br/>service role — bypasses RLS<br/>used in 421/485 routes]
  SR --> DB[(Postgres)]
  B -.->|public anon key in bundle| DB
```

What this means:
1. **Page gating is user experience, not security.** Pages are client components that call APIs, and the proxy does not authenticate `/api/*` (`src/proxy.ts:194-215`, matcher `:337-350`).
2. **Every API route must authorize itself.** 421 of 485 routes then read and write with the service role, so **RLS is not a second line of defense**.
3. **`profiles.role` is the root of trust.** Every helper decides access from it: `getAdminUserId` 227 calls, `getSalesUser` 191, `getUserIdFromRequest` 106, `getPlacementPartner` 29, `getWorkflowActor` 20, `getCoffeeUser` 18. Anything that lets a user write `role` defeats the whole model.
4. **The public anon key ships to every browser.** Any table whose RLS is off, or whose policy is `USING (true)` for PUBLIC, is directly reachable.

## 2. P0 findings (fix before any other work)

| ID | Finding | Evidence | Impact | Defensive fix |
|---|---|---|---|---|
| **P0-1*** | **Self-registration can create an `admin`.** The signup route used by the UI writes the client-supplied `role` to `profiles` with the service role, with no allowlist. The DB constraint permits `admin`. | `src/app/api/auth/signup-email/route.ts:19, 99-115`; `supabase/migrations/180_profiles_role_customer.sql:22-29`; `src/lib/adminAuth.ts:33-41` | Full platform compromise. Also the `handle_new_user` trigger trusts `raw_user_meta_data->>'role'` (`supabase/schema.sql:38`; live state NEEDS LIVE CHECK) | Server-side allowlist of self-selectable personas. Never read role from user metadata. A DB trigger that rejects role changes unless the caller is `service_role` |
| **P0-2*** | **`profiles` RLS policy applies to everyone.** `service_role_full_access_profiles` is `FOR ALL USING (true) WITH CHECK (true)` with **no `TO service_role`**, so it applies to PUBLIC. Never dropped. | `supabase/migrations/072_profiles_admin_access.sql:8-11`; same pattern in `053_location_agreements.sql:35`, `063_time_entries.sql:27-30`, `077_non_circumvention_agreements.sql:34` | If live: anyone with the anon key can read all profiles and update any profile, including `role`, payout fields and flags | `DROP POLICY`; owner-scoped SELECT/UPDATE; column-level `REVOKE UPDATE` on privileged columns; verify with `pg_policies` |
| **P0-3*** | **Operators' bank routing and account numbers are returned to anonymous callers.** `select("*")` on `profiles`, stripping only Stripe IDs (and contact fields for non-featured operators). | `src/app/api/operators/[id]/route.ts:11-40`; `src/app/api/operators/route.ts:58-84`; plaintext columns from `079_seller_payout_info.sql:7` | Financial PII disclosure. Probable notification obligations depending on jurisdiction (legal call) | Explicit column allowlist on every public read. Move bank data to a service-role-only table, or better, to the payout processor (Dwolla funding source) and **stop storing raw account numbers** |
| **P0-4*** | **QuickBooks OAuth callback is unauthenticated and ignores `state`.** It deletes the current connection and stores tokens for whichever company completes OAuth. | `src/app/api/quickbooks/oauth/route.ts:12-15` (state generated, never stored); `src/app/api/quickbooks/oauth/callback/route.ts:38-40` | The accounting/invoicing connection can be replaced; invoices and payment links could point to a foreign QuickBooks company | Bind `state` to the admin session (httpOnly cookie), verify on callback, require an admin session, confirm the expected realm before replacing |
| **P0-5*** | **Identity taken from a client-controlled header.** | `src/app/api/reviews/route.ts:23`; `src/app/api/requests/[id]/route.ts:102,142` | Forged reviews as any user; edit/delete any vending request | Use `getUserIdFromRequest` |
| **P0-6** | **41 tables have no `ENABLE ROW LEVEL SECURITY` in any migration**, with no REVOKE from anon. Includes `employees`, `employee_documents`, `candidates`, `candidate_documents`, `pipeline_payments`, `coffee_orders`, `coffee_applications`, `agreement_tokens`, `esign_documents`, `locations`, `intake_leads`, `email_logs`. | Migration scan (full list in the reviewer notes; summarized in 13) | NEEDS LIVE CHECK. If live: anonymous read/write of employee PII, payment records and bearer tokens | Enable RLS deny-by-default on every public table; REVOKE ALL from anon/authenticated where only the service role reads; CI posture test |
| **P0-7** | **A credential is committed to git.** `legacy/lead gen yelp api key` (129 bytes, token-shaped). `legacy/leads.csv` holds 500 business contact rows. | `git ls-files legacy` | Credential abuse; data exposure | Revoke and replace the key at the provider; delete `legacy/`; purge from history |

\* Re-verified directly by the lead auditor, in addition to the reviewer.

## 3. P1 findings

| ID | Finding | Evidence | Fix |
|---|---|---|---|
| P1-1 | Users can switch their own role to `locator`, `placement_partner`, `manufacturer_partner` or `customer` through a **denylist** | `src/app/api/auth/me/route.ts:99-133`. `locator`/`placement_partner` grant free Lead Generator (`src/lib/leadGeneratorAccess.ts:39-47,163`) and pass the placement-partner check (`src/lib/marketplaceAuth.ts:56`) | Allowlist; persona change becomes "add a workspace", which creates a pending enrollment |
| P1-2 | `GET /api/auth/me` auto-creates profiles using `user_metadata.role` and excludes only `admin`/`sales`, so `director_of_sales`, `market_leader` and `sales_manager` are reachable | `src/app/api/auth/me/route.ts:39-42` | Never derive role from user metadata |
| P1-3 | `market_leader` can create `admin` users | `src/app/api/sales/users/route.ts:30-35` | Only admins create staff; admins cannot be created via the sales API |
| P1-4 | Admin granted by hard-coded email list; `/api/auth/signup` creates **email-confirmed** accounts for any address | `src/lib/adminAuth.ts:5-8`; `src/app/api/auth/signup/route.ts:19-24` | Remove the list after backfilling staff roles; delete the unused confirmed-signup route |
| P1-5 | **Sales reps can act on any record by ID.** List routes scope rows inline by role (e.g. `src/app/api/sales/leads/route.ts:16-26`), but about 23 detail and mutation routes do not (process order, invoice remaining, lead emails, agreement send) | e.g. `src/app/api/sales/orders/[id]/process/route.ts`, `.../locations/invoice-remaining`, `src/app/api/sales/leads/[id]/emails`. The intended central helper `filterByRole` in `src/lib/permissions.ts` exists but is imported nowhere | Central `assertCanAccess(actor, table, id)` used by list and detail routes alike |
| P1-6 | PayPal and PandaDoc webhooks verify **only if** the secret env var is set. PandaDoc compares the header to the raw secret rather than an HMAC of the body | `src/app/api/webhooks/paypal/route.ts:7-22, 95-104`; `src/lib/pandadoc.ts:175-183` | Fail closed; correct HMAC with constant-time compare; for PayPal, re-fetch the capture before marking paid |
| P1-7 | Anonymous upload of "contract/receipt/order_pdf" documents attached to any sales account or order | `src/app/api/intake/upload/route.ts:15-75` | Require a lead-scoped token or a staff session |
| P1-8 | Customer contracts, order PDFs and pricing proposals live in **public** buckets with anon list policies | `documents`, `sales-documents`, `document-templates` (`013_documents_bucket.sql`); `src/app/api/sales/orders/[id]/send/route.ts:83-90` | Private buckets, short-lived signed URLs, path-scoped insert policies |
| P1-9 | Sales order PATCH lets the client set `payment_status`, `deposit_paid`, `total_value`, `invoice_status` | `src/app/api/sales/orders/[id]/route.ts` (~95-110) | Money state changes only from payment events or an audited admin action |
| P1-10 | Workflow mutations (incl. `payment-status`) check role but not assignment | `src/app/api/workflows/[id]/payment-status/route.ts:39-70` | Apply `canViewWorkflow` to mutations |

## 4. P2 findings

- Crons fail open when `CRON_SECRET` is unset; two also accept the secret as `?secret=`, which gets logged (`src/app/api/cron/verification-reminders/route.ts:6-9`, `inventory-digest:260-267`, `workflows/due-soon:79-84`).
- The email-verification gate trusts the user-writable `user_metadata.provider` and does not cover APIs (`src/proxy.ts:457-480`).
- Yahoo OAuth `state` is unsigned (`src/app/api/auth/yahoo/callback/route.ts:45-50`).
- Bearer tokens without expiry (`agreement_tokens`, location agreements, NCAs). `agreements/token/[token]` returns location decision-maker contact details indefinitely.
- Non-constant-time secret comparisons (QuickBooks, PandaDoc).
- Placement partners can file tier proposals on any open contract.
- Storefront claim-by-email combined with auto-confirmed signup lets an unverified account claim someone else's invite.
- No rate limiting or CAPTCHA on login, signup, lead forms, careers uploads or guest checkout. Login is proxied through the server, so Supabase sees Vercel IPs. The assistant limiter fails open on DB error.
- No security headers (CSP, HSTS, frame-ancestors) in `next.config.ts`.

## 5. What is done well (credit where due)

- Dwolla webhook HMAC fails closed with a constant-time compare. QuickBooks webhook HMAC fails closed and is idempotent on `event_id`.
- Admin routes spot-checked are properly guarded.
- Token portals use 256-bit random tokens.
- Checkout prices are computed server-side.
- Storefront quotes are scoped to the owner's tenant.
- Newer modules (commerce, assistant, business plan) ship **migration posture tests**. That is the right pattern to extend platform-wide.

## 6. Data isolation by data class

| Data class | Where | Current isolation | Gap |
|---|---|---|---|
| Identity & contact | `profiles` | Public SELECT in baseline schema; PUBLIC FOR ALL policy (072) | Anyone may read it; possibly anyone may write it |
| Payout bank details | `profiles.payout_*` (plaintext) | None effective | Public API leak (P0-3) |
| Employee / candidate PII | `employees`, `candidates`, documents tables | No RLS in migrations | P0-6 |
| Payments | `pipeline_payments`, `coffee_orders` | No RLS in migrations; PayPal fail-open | P0-6, P1-6 |
| Contracts & proposals | Public storage buckets | URL = access, forever | P1-8 |
| CRM leads & orders | Service-role routes | List scoping only | P1-5 |
| Storefront customer data | `storefront_*` | Tenant-scoped in code | Good; single-tenant customer model limits growth |
| Assistant data | `assistant_*` | RLS + REVOKE + posture tests | Good reference implementation |

## 7. Target access-control architecture

1. **One actor resolver.** `getActor(req)` returns `{ userId, staffRole, activeOrg, orgRole, entitlements }`. It replaces the 7+ helpers and about 142 inline role checks.
2. **One policy layer.** `can(actor, action, resource)` with explicit scopes: own, assigned, org, marketplace-approved, all. Every route calls it. A test fails the build if any `route.ts` neither calls it nor appears on an explicit `PUBLIC_API` list.
3. **Privileged columns writable only by the server.** Enforced by a DB trigger, not by route code.
4. **RLS deny-by-default on every table.** Service-role-only tables get `REVOKE ALL FROM anon, authenticated`. A migration posture test fails CI on any table without RLS or with a PUBLIC `USING (true)` policy.
5. **Generated database types.** Column mistakes in the 421 service-role routes then become compile errors.
6. **Workspace switching changes context, never permissions.** The server re-resolves membership on every request from the requested org ID; the client never asserts it.

## 8. Immediate owner actions (no code required)

1. Revoke the Yelp key.
2. In the Supabase SQL editor, run read-only checks:
   - `select polname, roles, cmd, qual from pg_policies where tablename='profiles';`
   - `select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;`
3. Confirm that `PAYPAL_WEBHOOK_ID`, the PandaDoc webhook secret and `CRON_SECRET` are set in production.
4. Review whether any `profiles.role='admin'` rows exist that staff did not create.
5. Get legal advice on whether the payout-data exposure requires notifying anyone.
