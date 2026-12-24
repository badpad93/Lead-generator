# Phase 0A — Emergency Remediation Report

**Branch:** `claude/phase-0a-remediation` (from `main` @ f76b311).
**Deployment status:** nothing has been deployed, pushed, or applied to any database. "Fixed" below always means *fixed in code on this branch and verified locally*. Production is **not** secure until the owner actions and deployment plan are completed and verified (see PHASE-0A-OWNER-ACTIONS.md, PHASE-0A-DEPLOYMENT-PLAN.md).

## Executive summary for the business owner

We found and fixed, in the code, every emergency issue on the list. The fixes aren't live yet: they need a short deployment, three database updates, and a handful of settings and decisions only you can make.

**What the fixes do once deployed:**

- **No one can make themselves an administrator.** Before, anyone could sign up as an admin, or switch their own account to a partner role, and see the entire business. Now only an admin can grant staff or partner access.
- **Bank details and private contact information stop leaking.** Operators' bank numbers, sellers' phone numbers and emails, and other customers' private requests were available to anyone on the internet. They're now shown only to the account owner and admins. Separately, a database update closes the back door that let anyone with the website's public key read or edit any profile.
- **Your QuickBooks connection can't be hijacked.** A stranger could have swapped your connected QuickBooks company. Now only a signed-in admin can connect it, and switching companies needs a deliberate confirmation.
- **Payments are recorded only when they're real.** Smart-cooler purchases are now marked paid when QuickBooks confirms payment. Duplicate payment notifications are processed once. Staff can no longer type an order into "paid" through the order editor; admins can override, with a reason that is logged.
- **Sales reps see only their own leads and orders.** Before, any rep could open or act on any record by changing a number in the address bar.
- **Private documents become private.** Contracts, receipts, order documents and candidate files are served through short-lived secure links instead of public links.
- **Automated systems refuse to run unprotected.** Scheduled jobs and payment/e-signature notifications now reject requests without the correct secret, instead of quietly accepting them.
- **Data is protected against accidental loss.** "Remove duplicate leads" no longer destroys history. It merges duplicates in a single safe step and keeps a full copy of each merged lead.
- **You'll hear about failures.** Server errors, failed scheduled jobs and failed payment notifications now raise alerts instead of failing silently.
- **Software updated.** All 16 known vulnerabilities in the software libraries we use are resolved. The production build works again; before, it was being blocked by a security check.

**What you need to do (details in PHASE-0A-OWNER-ACTIONS.md):**

1. Revoke the Yelp API key that was stored in the code.
2. Get legal advice on the bank-detail exposure.
3. Confirm a few secret settings exist in Vercel *before* deploying, or scheduled jobs and payment notifications will pause.
4. Review any admin or partner accounts you don't recognise.
5. Make four small business decisions:
   - manual "mark paid";
   - bank numbers in payout emails;
   - when to retire the admin email list;
   - when locators get free tools.

**What is still open:**

- Old documents already uploaded to the public area stay reachable by anyone who has the exact link, though they can no longer be listed. Moving them needs your approval.
- Admin payout emails still include full bank numbers, because admins have no other screen for them.
- Failures in individual email sends aren't all alerted yet.
- Broader soft-delete protection across the app is Phase 1 work.

## Status key

- **Fixed and locally verified:** code changed, regression tests pass locally, and the old code fails those tests.
- **Fixed but awaiting verification:** code changed and tested, but correctness depends on a production setting or behaviour that can't be checked locally.
- **Production action required:** the code part is done, but the fix only takes effect after an owner/DB action.
- **Partially resolved**, **Blocked**, **Unresolved**: as named.

## Summary table

| ID | Status | Production action outstanding |
|---|---|---|
| SEC-01 | Fixed and locally verified | Review existing privileged accounts (O4); apply D1 for DB-level guard |
| SEC-02 | Production action required | Apply migration D1, verify (O3/V1) |
| SEC-03 | Production action required | Deploy; apply D1 (closes direct-DB read); legal review (O2) |
| SEC-04 | Fixed but awaiting verification | Reconnect QuickBooks as admin after deploy (V3) |
| SEC-05 | Fixed and locally verified | Deploy |
| SEC-06 | Production action required | Apply D1, verify (O3/V1) |
| SEC-07 | Production action required | **Revoke Yelp key (O1)**; optional history purge (O6) |
| SEC-08 | Fixed and locally verified | Deploy |
| SEC-09 | Fixed and locally verified | Deploy; D1 |
| SEC-10 | Fixed and locally verified | Deploy; review staff accounts (O4) |
| SEC-11 | Partially resolved | Confirm own profile is admin (O5), then remove email allowlist |
| SEC-12 | Fixed and locally verified | Deploy |
| SEC-13 | Fixed but awaiting verification | Confirm webhook secrets / PandaDoc signature scheme (E2–E5) |
| SEC-14 | Fixed and locally verified | Deploy |
| SEC-15 | Production action required | Deploy code, then apply D3; decide on legacy public files |
| SEC-16 | Fixed and locally verified | Deploy |
| SEC-18 | Fixed but awaiting verification | Set `CRON_SECRET` before deploy (E1) |
| SEC-19 | Fixed and locally verified | Deploy; tell admins passwords are no longer emailed |
| TXN-01 | Partially resolved | Decision B1 on manual mark-paid route |
| TXN-02 | Fixed and locally verified | Deploy |
| TXN-03 | Partially resolved | Apply D2; broader soft delete is Phase 1 |
| OPS-01 | Partially resolved | Optional `OPS_ALERT_WEBHOOK_URL`; email-send alerts pending |
| DEP-01 | Fixed and locally verified | Deploy |

## Per-issue detail

### SEC-01: Public signup could create an admin
- **Status:** Fixed and locally verified.
- **Correction:**
  - New `src/lib/auth/selfServiceRoles.ts` is the single allowlist of roles people may give themselves: operator, locator, location_manager, plus the restricted storefront "customer" at signup.
  - `POST /api/auth/signup-email` maps any other value (admin, sales, etc.) to operator.
  - DB backstop: the guard trigger in migration D1 clamps roles copied from signup metadata by the auth trigger.
- **Files:**
  - `src/lib/auth/selfServiceRoles.ts`
  - `src/app/api/auth/signup-email/route.ts`
  - `supabase/migrations/20261101000000_phase0a_rls_hardening.sql`
- **Tests:**
  - `src/lib/auth/selfServiceRoles.test.ts`
  - `src/app/api/auth/authRoleEscalation.test.ts` (signup with admin/sales/market_leader/director/placement_partner stores operator)
  - `supabase/tests/phase0a_rls_harness.sql` §D (metadata admin clamped)
- **Verification:** tests pass. 11 of them fail against the original route.
- **Production actions:** O4 (review existing privileged accounts); D1.
- **Remaining risk:** accounts created through the hole before the fix keep their role until reviewed.
- **Rollback:** Vercel instant rollback to the previous deployment. Don't revert the allowlist; fix forward if a legitimate role is missing.

### SEC-02: `profiles` policy granted PUBLIC full access
- **Status:** Production action required.
- **Correction:**
  - Migration D1 drops `service_role_full_access_profiles` and the same unscoped pattern on `location_agreements`, `non_circumvention_agreements` and `time_entries`, replacing them with `TO service_role` policies.
  - It adds owner-only SELECT/UPDATE on profiles and a privileged-column guard trigger: end users may change only contact fields.
- **Files:**
  - `supabase/migrations/20261101000000_phase0a_rls_hardening.sql`
  - `supabase/tests/phase0a_rls_harness.sql`
  - `scripts/phase0a/verify-rls-migration.sh`
- **Tests:**
  - `src/lib/security/rlsPosture.test.ts`: replays all migrations. Before the fix it flags exactly the four audit policies; after the fix it flags none.
  - Postgres harness (§A–G).
- **Verification:**
  - The harness passes on local Postgres 16: anon reads 0 profiles; a user sees and edits only their own contact fields; self role and payout edits are rejected; the service role keeps access; re-applying is safe.
  - With the trigger removed, the harness catches the escalation.
- **Production actions:** apply D1 on a preview branch, then production; run the footer queries.
- **Remaining risk:**
  - Live policies may differ from the migrations (the schema isn't fully reproducible; Phase 1 TEC-01).
  - The O3 query shows the real state.
- **Rollback:**
  - Never re-create PUBLIC `USING (true)`.
  - If a legitimate browser read breaks, add a narrow owner policy.
  - Last resort: temporarily disable the guard trigger (API allowlists remain).

### SEC-03: Operators' bank details returned by a public API
- **Status:** Production action required (code fixed and verified; DB exposure closes with D1).
- **Correction:**
  - New `src/lib/publicProfileShape.ts` column allowlist.
  - `/api/operators` and `/api/operators/[id]` now select only allowlisted columns.
  - All routes reading `profiles` were reviewed: payout columns are reachable only by admin routes, the owner (`/api/auth/me`) and server-side payment code.
  - D1 removes the "Public profiles are viewable by everyone" policy (owner-only reads).
- **Files:**
  - `src/lib/publicProfileShape.ts`
  - `src/app/api/operators/route.ts`
  - `src/app/api/operators/[id]/route.ts`
  - D1 migration
- **Tests:**
  - `src/app/api/operators/operatorsPublicProfile.test.ts` (10 tests, incl. a scan proving only admin/owner routes mention payout columns)
  - harness §A
- **Verification:** tests pass and fail against the old routes.
- **Production actions:** deploy; D1; O2 legal review.
- **Remaining risk:**
  - Raw bank numbers are still stored in plaintext in `profiles`. Moving them to the payout processor is a follow-up.
  - Admin payout emails contain full bank numbers (decision B2). Masking was implemented, then reverted because admins have no other way to see the numbers to pay sellers.
- **Rollback:** instant deploy rollback restores the leak, so prefer adding a missing *public* field to the allowlist.

### SEC-04: QuickBooks OAuth callback unauthenticated, state unchecked
- **Status:** Fixed but awaiting verification (real Intuit round-trip can only be tested after deploy / in sandbox).
- **Correction:**
  - The start route (admin-only) stores a random state in an httpOnly, Secure, SameSite=Lax, 10-minute cookie, HMAC-signed and bound to the admin's user id.
  - The callback requires that cookie, a matching state (constant-time), the same admin's session, and the user still being an admin.
  - It never deletes the current connection first. Same company → updated in place. A different company is refused unless explicitly confirmed.
  - Constant-time compares throughout.
- **Files:**
  - `src/lib/quickbooksOAuthCookie.ts`
  - `src/lib/safeCompare.ts`
  - `src/app/api/quickbooks/oauth/route.ts`
  - `src/app/api/quickbooks/oauth/callback/route.ts`
  - `src/lib/quickbooks.ts`
  - `src/lib/commerce/paymentIsolation.test.ts` (pinned-file list updated, needs reviewer sign-off)
- **Tests:**
  - `src/app/api/quickbooks/oauthStateBinding.test.ts`
  - `oauthCallbackRealmId.test.ts` (updated)
- **Verification:** local tests pass; code reviewed by the lead.
- **Production actions:** after deploy, reconnect QuickBooks as admin and confirm the company (V3).
- **Remaining risk:**
  - An admin without a cookie session sees "could not be verified".
  - Switching companies requires Disconnect first.
- **Rollback:** deploy rollback. Don't remove the state check.

### SEC-05: Identity from `x-user-id` header
- **Status:** Fixed and locally verified.
- **Correction:** `reviews` POST and `requests/[id]` PATCH/DELETE use `getUserIdFromRequest`. Results: 401 (not signed in), 403 (not the owner), 404 (missing). Self-reviews are rejected.
- **Files:**
  - `src/app/api/reviews/route.ts`
  - `src/app/api/requests/[id]/route.ts`
- **Tests:** `src/app/api/requests/requestIdentityHeader.test.ts` (12).
- **Verification:** pass; fail on old code.
- **Production actions:** deploy.
- **Remaining risk:** none known.
- **Rollback:** deploy rollback; fix forward.

### SEC-06: Tables without RLS
- **Status:** Production action required.
- **Correction:**
  - D1 enables RLS on every public table lacking it, using a catalog sweep, so live-only tables are covered too.
  - It revokes anon/authenticated grants on the 41 service-only tables.
  - Browser-read tables (`coffee_pricing_tiers`, `vending_requests`) keep their policies.
- **Files:** D1 migration; harness.
- **Tests:**
  - `rlsPosture.test.ts`
  - harness §A3, §F2 (anon can't query `employees`; no table without RLS remains; active pricing tiers still readable)
- **Verification:** harness passes.
- **Production actions:** D1; verify with O3 queries.
- **Remaining risk:**
  - `vending_requests` remains publicly readable for public rows via PostgREST (needed for realtime). Its contact columns are a Phase 1 item.
  - Extension-owned tables are skipped with a notice.
- **Rollback:** add narrow policies; never disable RLS.

### SEC-07: Credential committed to git
- **Status:** Production action required.
- **Correction:**
  - The key file is removed from the tree and `.gitignore` extended.
  - A test fails if any credential-named file is tracked.
- **Files:** `legacy/lead gen yelp api key` (deleted), `.gitignore`, `src/lib/security/committedSecrets.test.ts`.
- **Verification:** test passes. File contents were never printed.
- **Production actions:** **O1 revoke at Yelp**; O6 history purge (optional); O7 decide on `legacy/leads.csv`.
- **Remaining risk:** the key remains valid and in history until revoked.
- **Rollback:** n/a.

### SEC-08: Open redirect after login
- **Status:** Fixed and locally verified.
- **Correction:**
  - `src/lib/safeRedirect.ts` accepts only same-origin relative paths: it rejects absolute, protocol-relative, backslash, scheme and control-character targets, including encoded forms.
  - Used by login, signup, and stored redirects (`storeRedirectAfterLogin` / `consumeRedirectAfterLogin`, which covers the OAuth callback).
- **Files:**
  - `src/lib/safeRedirect.ts`
  - `src/app/login/LoginClient.tsx`
  - `src/app/signup/SignupClient.tsx`
  - `src/lib/auth.ts`
- **Tests:** `src/lib/safeRedirect.test.ts` (24).
- **Verification:** pass.
- **Production actions:** deploy.
- **Remaining risk:** none known.
- **Rollback:** deploy rollback.

### SEC-09: Self-service role change / metadata role
- **Status:** Fixed and locally verified.
- **Correction:**
  - `PATCH /api/auth/me` now uses an allowlist: only between self-service roles, and only from a self-service role. Staff, partner and customer roles can't self-change.
  - The GET auto-create and the Yahoo OAuth state no longer honour non-self-service metadata roles.
  - Side benefit: re-saving a locator profile no longer resets approval to pending.
- **Files:**
  - `src/app/api/auth/me/route.ts`
  - `src/app/api/auth/yahoo/callback/route.ts`
  - `src/lib/auth/selfServiceRoles.ts`
- **Tests:** `authRoleEscalation.test.ts`.
- **Verification:** pass; fail on old code.
- **Production actions:** deploy; D1 (DB guard).
- **Remaining risk:** locators get free Lead Generator before approval (decision B4).
- **Rollback:** deploy rollback.

### SEC-10: Market leaders could create admins
- **Status:** Fixed and locally verified.
- **Correction:** `POST /api/sales/users`: directors and market leaders may add `sales` reps only. Admin, director and market-leader accounts need an admin.
- **Files:** `src/app/api/sales/users/route.ts`.
- **Tests:** `src/app/api/sales/users/staffCreation.test.ts`.
- **Verification:** pass.
- **Production actions:** O4.
- **Rollback:** deploy rollback.

### SEC-11: Legacy pre-confirmed signup and admin email list
- **Status:** Partially resolved.
- **Correction:**
  - Deleted `/api/auth/signup`, which had no callers and created email-confirmed accounts for any address.
  - The admin email allowlist now applies only to **confirmed** emails (`isConfirmedAllowlistedAdmin`, used by `getAdminUserId` and commerce admin checks).
  - The list itself is kept so the owner account isn't locked out (its profile role may not be `admin`).
- **Files:**
  - `src/app/api/auth/signup/route.ts` (deleted)
  - `src/lib/adminAuth.ts`
  - `src/lib/commerce/adminAccess.ts`
- **Tests:** `staffCreation.test.ts` (SEC-11 section).
- **Production actions:** O5, then remove the list (B3).
- **Remaining risk:** the email list still exists in code.
- **Rollback:** deploy rollback.

### SEC-12: Sales reps could act on any record by ID
- **Status:** Fixed and locally verified.
- **Correction:**
  - `src/lib/sales/accessRules.ts` + `assertCanAccess.ts` mirror the list-route rules. Leads: own for reps, any assigned for sales managers, all for elevated roles. Orders: created or assigned for reps. Agreements: created or via a visible order.
  - Applied to every dynamic sales route: 6 lead, 16 order, 5 agreement and 7 account/deal routes. 8 were already scoped; 1 (shared collateral) is intentionally open.
  - Fulfillment items must belong to the URL's order.
  - Document attachment is checked.
- **Files:** `src/lib/sales/*`; ~35 routes under `src/app/api/sales/**`; `src/app/api/sales/documents`.
- **Tests:**
  - `src/lib/sales/assertCanAccess.test.ts`
  - `src/lib/sales/salesRouteScoping.test.ts` (fails if any new dynamic sales route lacks a check)
- **Verification:** pass.
- **Production actions:** deploy.
- **Remaining risk:**
  - Accounts and deals remain visible to all reps (matches list routes; business decision).
  - Agreements without an order created by others are now hidden from reps.
- **Rollback:** deploy rollback; adjust rules forward.

### SEC-13: Webhooks failed open
- **Status:** Fixed but awaiting verification.
- **Correction:**
  - PayPal, PandaDoc and Dwolla: a missing secret → 500, a bad signature → 401.
  - PayPal: a payment is marked completed only after a re-fetched capture is COMPLETED with matching amount and currency. Fixed an event-lookup precedence bug. Duplicate deliveries are a no-op.
  - PandaDoc: hex HMAC-SHA256 of the raw body, constant-time.
  - Dwolla: repeated completion doesn't re-stamp or re-email.
  - QuickBooks: constant-time HMAC.
- **Files:** `src/app/api/webhooks/{paypal,esign,dwolla,quickbooks}`, `src/lib/pandadoc.ts`.
- **Tests:** `src/app/api/webhooks/webhookFailClosed.test.ts`.
- **Production actions:** E2–E5. Confirm PandaDoc's signature location (`?signature=`).
- **Remaining risk:**
  - The PandaDoc scheme is assumed from its documentation.
  - An e-sign completion still marks pipeline payments complete (existing business flow, flagged).
- **Rollback:** set the missing secret; adjust only the signature location if needed.

### SEC-14: Public GETs leaked paid fields, seller contacts, other users' requests
- **Status:** Fixed and locally verified.
- **Correction:**
  - Allowlisted teaser shapes (`src/lib/publicListingShapes.ts`) for `/api/requests`, `/api/requests/[id]`, `/api/routes`, `/api/routes/[id]` and `/api/user-listings(/[id])`. Owners, buyers and admins get full rows.
  - `mine=true` / `saved=true` no longer trust a `user_id` query parameter; this was a real hole.
  - Unapproved listings return 404 to strangers.
- **Files:**
  - `src/lib/publicListingShapes.ts`
  - `src/lib/requesterContext.ts`
  - the routes above
- **Tests:** `src/app/api/requests/publicListingTeaser.test.ts` (20).
- **Production actions:** deploy.
- **Remaining risk:**
  - Direct PostgREST reads of public `vending_requests` rows (see SEC-06).
  - The "Seller:" line is hidden before purchase.
- **Rollback:** add fields to the allowlist rather than revert.

### SEC-15: Contracts and order PDFs in public buckets
- **Status:** Production action required.
- **Correction:**
  - Migration D3 (`20261101000500_sec15_private_document_buckets.sql`) makes `sales-documents` and `document-templates` private and drops their anon/any-user read policies. It limits `sales-documents` uploads to staff.
  - On `documents` (kept public for listing photos) it removes anonymous and any-user listing.
  - App code stores paths instead of public URLs and signs links at read time (1 h), including for old rows holding public URLs.
  - New contracts, call lists and order documents go to `sales-documents`.
- **Files:**
  - `src/lib/storage/privateDocuments.ts`
  - ~25 routes/pages
  - D3 migration
  - `supabase/tests/phase0a_storage_harness.sql`
- **Tests:**
  - `src/lib/storage/privateDocuments.test.ts`
  - storage harness (anon lists nothing; operators can't list or upload private files; listing-photo uploads still work; staff keep access; nothing deleted)
- **Production actions:** deploy code **then** apply D3. Decide whether to copy legacy files out of the public `documents` bucket.
- **Remaining risk:**
  - Previously uploaded contracts, order HTML and call lists in `documents/` stay downloadable by exact URL. They can no longer be listed.
  - Any signed-in user can upload to the public `documents` bucket (needed for listing photos).
- **Rollback:** code works with either bucket setting. Never make buckets public again.

### SEC-16: Anonymous intake uploads
- **Status:** Fixed and locally verified.
- **Correction:** `/api/intake/upload` requires a sales session with access to the target account/order. It returns 401 without a session and rejects path-like file types.
- **Files:** `src/app/api/intake/upload/route.ts`.
- **Tests:** `src/app/api/intake/upload/intakeUpload.test.ts`.
- **Production actions:** deploy.
- **Remaining risk:**
  - Non-staff can no longer upload from `/location-intake`.
  - Pre-existing bug: `file_type: "w9"` is rejected by the DB constraint.
- **Rollback:** deploy rollback.

### SEC-18: Cron endpoints failed open
- **Status:** Fixed but awaiting verification.
- **Correction:** `src/lib/cronAuth.ts` accepts only Bearer `CRON_SECRET` (constant-time), returns 500 if unset, and ignores `?secret=`. Applied to all 7 cron routes and `/api/digest/send`.
- **Tests:** `src/lib/cronAuth.test.ts`.
- **Production actions:** **E1 `CRON_SECRET` before deploy**.
- **Remaining risk:** external callers using `?secret=` (two jobs not in vercel.json) will be refused.
- **Rollback:** set the secret; don't loosen the check.

### SEC-19: Staff credentials emailed in plaintext
- **Status:** Fixed and locally verified.
- **Correction:**
  - Credential emails carry no passwords.
  - Platform access uses a one-time Supabase password-setup link, sent only to the member's own account address.
  - The admin form's password fields are removed.
- **Files:**
  - `src/lib/teamCredentials/{emails,render}.ts`
  - `src/app/api/admin/team/[id]/send-credentials/route.ts`
  - `src/app/sales/team/SendCredentialsModal.tsx`
- **Tests:** `src/lib/teamCredentials/sendCredentials.test.ts` (Resend mocked).
- **Production actions:** deploy; tell admins.
- **Remaining risk:** passwords for other systems must be shared outside email.
- **Rollback:** deploy rollback.

### TXN-01: Order PATCH could set money state
- **Status:** Partially resolved.
- **Correction:**
  - `src/lib/orders/orderPatchPolicy.ts`: money fields (totals, deposits, balances, payment/invoice status, paid statuses) are rejected for non-admins (403).
  - Admins must give `override_reason`; each override writes `audit_logs` (before/after) and `order_activity_log`.
- **Files:** `src/app/api/sales/orders/[id]/route.ts`, `src/lib/orders/orderPatchPolicy.ts`.
- **Tests:** `src/app/api/sales/orders/orderPatchMoneyFields.test.ts`.
- **Production actions:** decision B1.
- **Remaining risk:** `POST /api/sales/orders/[id]/status` `mark_paid` / `mark_deposit_paid` remains available to sales users for offline payments.
- **Rollback:** deploy rollback.

### TXN-02: Smart-cooler purchases never marked paid; duplicate processing
- **Status:** Fixed and locally verified.
- **Correction:**
  - The verified QuickBooks payment webhook marks a `smart_cooler_purchases` row paid only when QuickBooks reports a zero balance, using a conditional update (idempotent).
  - `paymentLedger` now treats a racing duplicate event as already processed, instead of processing it twice.
- **Files:**
  - `src/lib/smartCoolerPayment.ts`
  - `src/app/api/webhooks/quickbooks/route.ts`
  - `src/lib/paymentLedger.ts`
- **Tests:**
  - `src/app/api/webhooks/smartCoolerPaymentWebhook.test.ts` (3 deliveries → processed once)
  - `src/lib/paymentLedgerIdempotency.test.ts`
- **Production actions:** deploy.
- **Remaining risk:**
  - Pre-existing purchases aren't backfilled.
  - A narrow in-flight redelivery window remains (needs a claim column).
- **Rollback:** deploy rollback.

### TXN-03: Non-transactional writes and hard deletes
- **Status:** Partially resolved.
- **Correction:**
  - Migration D2 adds `sales_lead_merges` and `merge_duplicate_sales_lead()`. In one transaction it repoints **every** FK referencing the lead (discovered from the catalog, including the cascade tables that used to lose email history), snapshots the duplicate, then removes the empty row.
  - `/api/admin/dedup-leads` uses it, refuses (503) if the migration is absent, and reports failures without partial changes.
  - (The order-delete path behind the documented order #108 loss was already guarded before this phase.)
- **Files:**
  - `supabase/migrations/20261101000100_phase0a_safe_lead_merge.sql`
  - `src/app/api/admin/dedup-leads/route.ts`
  - `src/app/sales/leads/page.tsx` (confirm text)
  - `supabase/tests/phase0a_lead_merge_harness.sql`
- **Tests:**
  - `src/app/api/admin/dedup-leads/dedupLeads.test.ts`
  - Postgres harness (history kept, all references moved, snapshot stored, idempotent)
- **Production actions:** D2.
- **Remaining risk:**
  - ~68 other hard-delete routes and other sequential multi-table writes remain (Phase 1).
  - Dedup still matches on business name only.
- **Rollback:** merges are reversible from `sales_lead_merges`.

### OPS-01: No monitoring or alerting
- **Status:** Partially resolved.
- **Correction:**
  - `src/instrumentation.ts` `onRequestError` reports every uncaught server error.
  - `withMonitoring` wraps all cron routes and the PayPal/PandaDoc/Dwolla webhooks, reporting exceptions and 5xx responses.
  - `src/lib/monitoring` writes structured `[ops-alert]` log lines and optionally forwards them to `OPS_ALERT_WEBHOOK_URL`, de-duplicated. It never throws and logs no personal data.
- **Tests:** `src/lib/monitoring/monitoring.test.ts` (19, incl. a coverage check of every cron/webhook route).
- **Production actions:** optional E6; watch logs for 48 h.
- **Remaining risk:**
  - Email-send failures (42 separate email clients) and handled 5xx responses in the byte-pinned QuickBooks webhook aren't alerted.
  - No dedicated error-tracking provider (decision D10).
- **Rollback:** deploy rollback (purely additive).

### DEP-01: Vulnerable dependencies
- **Status:** Fixed and locally verified.
- **Correction:** `next` and `eslint-config-next` 16.4.2 → 16.4.6; pnpm overrides `dompurify ^3.5.2`, `semver@^7 ^7.8.6`, `semver@^6 ^6.3.2`.
- **Files:** `package.json`, `pnpm-lock.yaml`.
- **Verification:**
  - `pnpm audit --prod`: 16 advisories (1 high) → **0**.
  - The production build, which failed at baseline with Next's `SecurityFatalError`, now passes.
- **Production actions:** deploy.
- **Remaining risk:** the build environment runs Node 22 locally; production uses Node 24 (per `engines`).
- **Rollback:** deploy rollback.

## Commits on the branch (oldest first)

The branch starts with the audit docs (80312a9, f68c679, ca6c229), then:

| Commit | Issue | Change |
|---|---|---|
| 24fa483 | SEC-01, SEC-09 | Role allowlist |
| c01a227 | SEC-18 | Cron fail-closed |
| 02d1898 | SEC-03 | Public operator profile allowlist |
| 2bdbdf3 | SEC-05 | Session identity, not header |
| 3978297 | SEC-13 | Webhooks fail closed |
| f4c9c0c | SEC-10, SEC-11 | Staff creation; legacy signup removed |
| 74ae07a | SEC-04 | QuickBooks OAuth binding |
| 9f60737, df71427 | SEC-02, SEC-06 | RLS migration and harness |
| d75990f | SEC-14 | Public listing shapes |
| 7317d07 | SEC-12 | Sales route scoping |
| c6138ff | TXN-02 | Smart-cooler paid + dedupe |
| 8725cda | SEC-08 | Safe redirects |
| 6d1087b | SEC-16 | Intake upload |
| 4e51886 + 6b625fd | (SEC-03 follow-up) | Masking, then reverted |
| 0d2404f | SEC-07 | Key file removed |
| 61417d5 | TXN-01 | Order money fields |
| 3368a06 | SEC-19 | No passwords in email |
| ab037fa | DEP-01 | Dependency upgrades |
| 459f43d | TXN-03 | Safe lead merge |
| 364c1d2, 4ed9ab7 | OPS-01 | Monitoring |
| d8e50f3, 32f9597 | SEC-15 | Private buckets and harness |
| merge commits | — | Integrating the three parallel work streams |
