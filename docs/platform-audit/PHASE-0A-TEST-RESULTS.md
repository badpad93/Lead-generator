# Phase 0A: Test Results (sanitized)

All results are **local**: a temporary development container, synthetic data only, and a throwaway local Postgres. **No production system was contacted, and no production verification has been performed** (see the last section).

Environment:
- Node 22 (the repository's engine setting asks for 24; this only produces a warning)
- pnpm 10.11.1
- Postgres 16 (local, for migration harnesses)
- Placeholder hosting credentials for build and type checks

## Original vs final

| Check | Original (`main` before Phase 0A) | Final (remediation branch) |
|---|---|---|
| Lint (strict, zero warnings) | pass | **pass** |
| Type check | pass | **pass** |
| Unit and regression tests | **107 files / 1,011 tests** pass | **134 files / 1,332 tests** pass (27 new files, 321 more tests) |
| Production build | **FAIL** (framework security check) | **pass** |
| Dependency audit (production) | 16 advisories (1 high, 10 moderate, 5 low) | **0** |
| Database migration harnesses | n/a | **4 / 4 pass** |

## Regression coverage by issue

| Issue | Regression tests |
|---|---|
| SEC-01, SEC-09 | Role allowlist unit tests; signup / profile route tests; database harness (signup backstop) |
| SEC-02, SEC-06 | Migration posture test (replays all migrations); database access-rules harness |
| SEC-03 | Public profile shape tests; payout email and payout API masking tests; source scan (no email or log statement carries bank fields) |
| SEC-04 | Accounting connection binding tests |
| SEC-05 | Session-identity route tests |
| SEC-07 | Committed-credential file guard |
| SEC-08 | Safe-redirect unit tests (24) |
| SEC-10, SEC-11 | Staff-creation and admin-list tests |
| SEC-12 | Access-rule tests; route coverage test (fails if a new sales record route lacks a check) |
| SEC-13 | Fail-closed and signature tests for each integration |
| SEC-14 | Public listing teaser tests |
| SEC-15 | Private-document link tests; storage harness; legacy relocation plan and safety tests |
| SEC-16 | Intake upload route tests |
| SEC-18 | Scheduled-job authentication tests |
| SEC-19 | Credential email tests (no password in any payload or audit row) |
| TXN-01 | Order money-field tests; manual-payment audit tests |
| TXN-02 | Purchase-paid webhook test (three deliveries processed once); ledger idempotency tests |
| TXN-03 | Duplicate-merge route tests; lead-merge harness; recoverable-delete tests, harness and route scan |
| OPS-01 | Monitoring tests; route coverage for scheduled jobs and notifications; email-failure alert and privacy tests; scan for unmonitored email clients |
| DEP-01 | Dependency audit + production build |

## Evidence that the tests catch the original problems

- **Role tests:** 11 fail against the original code.
- **Migration posture test:** reports exactly the four unsafe database rules when the fix is excluded, and none when it is included.
- **Database harnesses:** each one fails when its key safeguard is removed:
  - the access-rules harness when the protected-field guard is removed;
  - the recoverable-delete harness when dependent-record capture is disabled;
  - the storage harness checks the exposure exists before the migration and is closed after it.
- **Source scans** flag the original code:
  - the bank-field email scan flags the original payout email;
  - the delete scan flags a reinstated direct delete.
- **Payment-file integrity:** the byte-equality check had been skipping itself because the repository history was incomplete. With full history it runs and passes. CI now fetches full history so it runs there too.

## Database harness results (local throwaway Postgres 16)

```
PHASE0A RLS HARNESS: ALL ASSERTIONS PASSED
PHASE0A LEAD MERGE HARNESS: ALL ASSERTIONS PASSED
PHASE0A STORAGE HARNESS: ALL ASSERTIONS PASSED
PHASE0A DELETE ARCHIVE HARNESS: ALL ASSERTIONS PASSED
```

**Limits:** the harnesses use a minimal stand-in for the hosting platform's authentication and storage schemas. Each migration must be applied to a preview database first.

## Not verifiable locally

- Live accounting connection round-trip.
- Real signatures from the payment, e-signature and payout providers (constructed signatures were used).
- Scheduled-job header delivery on the hosting platform.
- Expiring-link generation against real storage.
- Password-setup link delivery and real email delivery (the email provider was mocked).
- Browser click-through.

## Production verification

Not performed. To be completed after deployment:

| Check | Result | Date / by |
|---|---|---|
| M1 verification checks (before and after) | — | — |
| M2 / M4 function checks | — | — |
| M3 storage checks | — | — |
| Post-deploy smoke checks (deployment plan, stage 3) | — | — |
| Urgent containment U1–U7 completed | — | — |
