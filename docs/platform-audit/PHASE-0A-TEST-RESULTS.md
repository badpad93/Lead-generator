# Phase 0A — Test Results

All results below are **local**: a cloud development container, synthetic data only, and a throwaway local Postgres. No production system was contacted. Production verification has **not** been performed (see §Production).

Environment:
- Node 22 (the repo's `engines` field asks for 24, a warning only)
- pnpm 10.11.1
- Postgres 16 (local, for migration harnesses)
- Placeholder Supabase env vars for build/typecheck

## Baseline vs final

| Check | Baseline (`main` @ f76b311) | Final (`claude/phase-0a-remediation`) |
|---|---|---|
| `pnpm lint:strict` | pass | **pass** |
| `pnpm typecheck` | pass | **pass** |
| `pnpm test` | 107 files / 1,011 tests pass | **129 files / 1,303 tests pass** |
| `pnpm build` | **FAIL**: Next.js 16.4.2 `SecurityFatalError` | **pass** ("Compiled successfully") |
| `pnpm audit --prod` | 16 advisories (1 high, 10 moderate, 5 low) | **0** ("No known vulnerabilities found") |
| Migration harnesses (`scripts/phase0a/verify-rls-migration.sh`) | n/a | **3 / 3 pass** |

## New regression tests (22 Vitest files + 3 SQL harnesses)

| Issue | Test |
|---|---|
| SEC-01, SEC-09 | `src/lib/auth/selfServiceRoles.test.ts`, `src/app/api/auth/authRoleEscalation.test.ts` |
| SEC-02, SEC-06 | `src/lib/security/rlsPosture.test.ts`, `supabase/tests/phase0a_rls_harness.sql` |
| SEC-03 | `src/app/api/operators/operatorsPublicProfile.test.ts` |
| SEC-04 | `src/app/api/quickbooks/oauthStateBinding.test.ts` |
| SEC-05 | `src/app/api/requests/requestIdentityHeader.test.ts` |
| SEC-07 | `src/lib/security/committedSecrets.test.ts` |
| SEC-08 | `src/lib/safeRedirect.test.ts` |
| SEC-10, SEC-11 | `src/app/api/sales/users/staffCreation.test.ts` |
| SEC-12 | `src/lib/sales/assertCanAccess.test.ts`, `src/lib/sales/salesRouteScoping.test.ts` |
| SEC-13 | `src/app/api/webhooks/webhookFailClosed.test.ts` |
| SEC-14 | `src/app/api/requests/publicListingTeaser.test.ts` |
| SEC-15 | `src/lib/storage/privateDocuments.test.ts`, `supabase/tests/phase0a_storage_harness.sql` |
| SEC-16 | `src/app/api/intake/upload/intakeUpload.test.ts` |
| SEC-18 | `src/lib/cronAuth.test.ts` |
| SEC-19 | `src/lib/teamCredentials/sendCredentials.test.ts` |
| TXN-01 | `src/app/api/sales/orders/orderPatchMoneyFields.test.ts` |
| TXN-02 | `src/app/api/webhooks/smartCoolerPaymentWebhook.test.ts`, `src/lib/paymentLedgerIdempotency.test.ts` |
| TXN-03 | `src/app/api/admin/dedup-leads/dedupLeads.test.ts`, `supabase/tests/phase0a_lead_merge_harness.sql` |
| OPS-01 | `src/lib/monitoring/monitoring.test.ts` |
| DEP-01 | `pnpm audit --prod` + `pnpm build` |

Existing tests updated where behaviour intentionally changed:
- `paymentIsolation.test.ts`: pinned payment-file hashes, re-pinned for SEC-04/13/TXN-02; reviewer sign-off needed.
- `oauthCallbackRealmId.test.ts`
- `adminCatalog.test.ts` mock

## Proof that the tests catch the original bugs

- **SEC-01/09:** 11 of the role-escalation tests fail when run against the original routes.
- **SEC-02/06:** `rlsPosture.test.ts`, with the Phase 0A migration excluded, reports exactly the four unsafe PUBLIC policies named in the audit; with it included, none.
- **SEC-02 harness:** with the `phase0a_profiles_guard` trigger removed, the harness fails at the self-escalation assertion (B4).
- **SEC-15 harness:** asserts the precondition (anonymous users *can* list contracts before the migration) before asserting they can't afterwards.
- **SEC-03/05/14, SEC-12, TXN-01/02:** the sub-agents' reports state the tests fail on the original code. Spot-checked for SEC-03 and SEC-05.

## Migration harness results (local throwaway Postgres 16, port 54331)

```
PHASE0A RLS HARNESS: ALL ASSERTIONS PASSED
PHASE0A LEAD MERGE HARNESS: ALL ASSERTIONS PASSED
PHASE0A STORAGE HARNESS: ALL ASSERTIONS PASSED
```

What they prove:
- **RLS:** anon reads no profiles but still reads active pricing tiers; a user reads and edits only their own contact fields; role and payout self-edits are rejected; signup metadata `admin` is clamped to operator; the service role and SQL editor keep full access; no PUBLIC `USING (true)` policy and no table without RLS remains; re-running the migration is safe.
- **Lead merge:** children of the duplicate (including those that would previously have been cascade-deleted) move to the kept lead; a snapshot is stored; bad input is refused without changes.
- **Storage:**
  - `sales-documents` and `document-templates` become private, while `documents` stays public for listing photos.
  - Anonymous users and operators can't list them, and operators can't upload contracts.
  - Listing-photo uploads still work, and staff keep access.
  - No object is deleted, and re-running is safe.

**Limits:** these harnesses use a minimal stand-in for Supabase's `auth` and `storage` schemas, not Supabase itself. The real Supabase storage API and the live database's actual policies may differ. Apply on a Supabase preview branch first (deployment plan step 1).

## Not verified locally

- Real Intuit/QuickBooks OAuth round-trip (SEC-04) and real PayPal/PandaDoc/Dwolla signatures (SEC-13). Verified only with constructed signatures.
- Vercel cron header delivery (SEC-18).
- Supabase signed-URL generation against real buckets (SEC-15).
- Supabase password-recovery link delivery (SEC-19). Resend and Supabase were mocked.
- Browser UI flows. No end-to-end browser run was performed in this phase.

## Production

Not yet performed. To be filled in after deployment:

| Check | Result | Date / by |
|---|---|---|
| O3 policy/RLS queries before D1 | — | — |
| D1 footer verification queries | — | — |
| D3 storage verification queries | — | — |
| V1–V6 (PHASE-0A-OWNER-ACTIONS.md) | — | — |
