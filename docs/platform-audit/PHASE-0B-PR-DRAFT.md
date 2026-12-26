# Phase 0B: owner decisions B1–B4 and release readiness

## Executive summary

This pull request implements the four approved owner decisions (B1–B4). It also adds database migration test scripts and sanitized release-readiness documents.
- **It changes no database, no settings and no dependencies.**
- B1–B4 need no database change.
- Merging deploys it to production through the hosting integration, so **merge only after the conditions below.**

Separately, the Phase 0A fixes (#836) are already merged and reported deployed. **Their production state, including the database updates and settings, is still unverified** (see `docs/platform-audit/PHASE-0B-RELEASE-READINESS.md`).

## B1–B4 implementation summary

- **B1: manual payment confirmation by administrators only**
  - Sales order status route: `mark_paid` / `mark_deposit_paid` return 403 for every non-admin role before any read or write. The order page shows the control to admins only.
  - Sales workflow payment override: `paid` / `partial` are now admin-only. Other statuses keep their existing permission. The list quick action and the detail selector follow the same rule.
  - The order edit route was already admin-only for payment fields, with a reason (Phase 0A). Admin confirmations stay audited.
  - The rule lives in a dependency-free module (`manualPaymentPolicy`), so client pages don't import the server-side audit module, which pulls in the service-role client. A test guards this.
- **B2: staged retirement of the hard-coded admin list**
  - `ADMIN_EMAIL_FALLBACK=disabled` turns the list off everywhere. Left unset, behaviour is unchanged.
  - The database role is checked first. An `[admin-allowlist]` warning (user id only) is logged whenever the list alone grants admin.
  - The QuickBooks OAuth admin check now requires a confirmed email.
  - Deleting the list is a later follow-up.
- **B3: document relocation dry run only**
  - `--apply` refuses without `RELOCATION_APPLY_APPROVED=yes`, before any database access.
  - `--report=` writes a review file readable only by its owner (no URLs). The file name is git-ignored.
- **B4: free Lead Generator for approved locators only**
  - Pending and refused locators get no access and no payment prompt. Admin override and active placement-partner contracts are preserved.
  - Refused locators see a plain "not approved" message instead of "under review".
  - The dashboard card is inactive for them, with an explanation.
  - The subscribe page never shows them the operator price.

## Customer impact

- Directors of sales and market leaders lose manual payment confirmation. They need an administrator on duty. Sales reps and managers see no change on screen.
- Pending locators lose free Lead Generator access until approved.
- No change for coffee customers, approved locators, placement partners, paying operators or payment and payout processing.
- Draft internal messages are in `docs/platform-audit/PHASE-0B-CUSTOMER-IMPACT.md` (not sent).

## Verification results

| Check | Result |
|---|---|
| Tests | **1,377 passed / 0 failed / 0 skipped**, in 139 files (baseline 1,359) |
| New regression tests | 45 since the end of Phase 0A; the key B1 and B4 tests fail on the old code |
| Database test scripts | **6/6 pass**, including 2 new combined-order scripts (any order, run twice, no data loss, app-compatible) |
| Lint (strict), type checks, production build | Pass |
| Production dependency audit | No known vulnerabilities |
| Payment file protection | Pass with full history; **no protected baseline changed** |

## Deployment prerequisites

1. Owner review and approval.
2. An administrator completes the read-only production checks (restricted runbook), so the release's effect can be told apart from existing issues.
3. Internal messages shared (B1 especially).
4. The number of pending locators affected has been reviewed.

**No database update is required for this pull request.**

## Known limitations

- No end-to-end tests exist, and the app was not run against a database. Workflow status: 19 partially verified, 7 require production verification.
- The database test scripts use simplified table copies.
- B2 retirement needs owner verification of administrator roles before the switch is used.

## Recovery strategy

- Promote the previous production deployment (instant), then fix forward. There are no database changes to undo.
- B2: remove the setting to restore the legacy list immediately.
- Never restore the previous open database rules as a recovery step.

## Outstanding owner decisions

- When to apply each database update M1–M4. Each needs separate approval; M4 and M2 are urgent.
- Whether to resend any payment or e-signature events refused since the Phase 0A deploy. This needs separate approval.
- When to switch off the legacy admin list (after role verification).
- Whether to approve the B3 relocation after reviewing the dry run.
- Repository visibility change (decided; needs a repository administrator).

Merging and deployment are left to the owner.
