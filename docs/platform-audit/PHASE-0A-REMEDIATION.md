# Phase 0A: Remediation Status (sanitized)

**Branch:** `claude/phase-0a-remediation` (pull request #836).
**Deployment status (updated 2026-12-25): merged to `main`, and the hosting provider reports a completed production deployment. Production verification has NOT been done,** and the database updates are unconfirmed (see PHASE-0B-RELEASE-READINESS.md). This document was written before the merge. Every "fixed" below means fixed in code and verified locally with synthetic data. **Production must not be considered secure** until the deployment plan's verification steps pass.

The detailed technical report, with exact locations, verification queries and the credential inventory, is restricted (see README.md).

## Summary for the business owner

**What is done (in code, tested locally)**

All 23 Phase 0A issues have a code correction and regression tests:
- Account permissions can no longer be self-granted.
- Banking and private contact details are no longer served publicly, and they no longer appear in payout emails. Admins now see bank details only in a signed-in payout screen, and every view is logged.
- Payment status changes only on a verified payment or a recorded manual action.
- Duplicate payment notifications are processed once.
- Sales staff see only their own records.
- Private documents use expiring links.
- Automated jobs and integration notifications refuse requests without the correct secret.
- Deleting a financial record now keeps a complete, restorable copy.
- Server errors, failed jobs, failed payment notifications and failed emails raise alerts.
- All known vulnerable software libraries are patched.

**What is not done**

- **Nothing is live.** The fixes need a deployment, four database updates and several settings, all in a set order.
- **Some protection is still needed outside the code**, and some of it is urgent: revoke one exposed key, change passwords that were previously emailed, review admin accounts, and confirm the QuickBooks company. Details are in PHASE-0A-OWNER-ACTIONS.md, items U1–U7.
- **Four business decisions remain:**
  - who may mark orders paid by hand;
  - when to retire the hard-coded admin list;
  - moving old documents out of public storage;
  - when locators get the free tool.

## Status key

| Status | Meaning |
|---|---|
| **Fixed and locally verified** | Corrected, with regression tests that pass locally (and fail without the fix) |
| **Fixed, awaiting verification** | Corrected and tested, but depends on a production setting or third-party behaviour that can't be checked locally |
| **Production action required** | Code part done; protection starts only after a database or configuration step |
| **Partially resolved** | Main risk reduced; a business decision or later phase is needed to finish |

## Status matrix: all 23 Phase 0A issues

Deployment dependencies:
- **M1:** access-rules migration.
- **M2:** lead-merge migration.
- **M3:** document-storage migration, applied *after* the code is deployed.
- **M4:** recoverable-delete migration.
- **E1–E5:** required secret settings.
- **Code:** the application deployment.

| ID | Original issue (business terms) | Correction | Local verification | Remaining production requirements | Remaining business decisions | Deployment dependencies | Rollback readiness | Status |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | Public signup could create privileged accounts | Signup roles limited to self-service roles; database backstop | Unit + route tests; database harness | Review existing privileged accounts | — | Code; M1 | Instant code rollback; no unsafe rollback needed | Fixed and locally verified |
| SEC-02 | Database rule allowed unrestricted profile access | Unsafe rules replaced; owner-only profile access; protected-field guard | Migration replayed and asserted in a local Postgres harness; posture test | Apply M1; run verification checks | — | M1 | Forward fix only (add narrow rule); never restore old rule | Production action required |
| SEC-03 | Banking details exposed publicly | Public profile fields allowlisted; bank numbers removed from emails; admin-only, audited payout screen | Route, email and source-scan tests | Apply M1; legal review of past exposure | Long-term: move bank data to the payout processor | Code; M1 | Code rollback restores exposure: fix forward instead | Production action required |
| SEC-04 | Accounting connection could be replaced by a stranger | Connection bound to a signed-in admin with a one-time token; no silent company change | Unit tests with constructed callbacks | Confirm connected company; reconnect as admin after deploy | — | Code; E5 | Code rollback; re-connect | Fixed, awaiting verification |
| SEC-05 | Identity taken from caller-supplied data | Identity from the verified session only | Route tests | — | — | Code | Code rollback | Fixed and locally verified |
| SEC-06 | Tables without database access rules | Access rules enabled on all tables; direct access to internal tables revoked | Local Postgres harness | Apply M1; run checks | — | M1 | Add narrow rules; never disable | Production action required |
| SEC-07 | Credential committed to source control | File removed; guard test; ignore rules | Source test | **Revoke the key (urgent).** Optional history purge | — | None (owner action) | n/a | Production action required |
| SEC-08 | Login could redirect to another site | Redirects limited to this site | 24 unit tests | — | — | Code | Code rollback | Fixed and locally verified |
| SEC-09 | Users could change their own role | Role changes limited to self-service roles; database backstop | Route tests; harness | — | Locator free-tool timing | Code; M1 | Code rollback | Fixed and locally verified |
| SEC-10 | Managers could create higher-privilege staff | Only admins create elevated staff | Route tests | Review staff accounts | — | Code | Code rollback | Fixed and locally verified |
| SEC-11 | Legacy signup path and hard-coded admin list | Legacy path removed; admin list requires a confirmed email. Phase 0B (not yet merged): off switch and staged retirement | Route tests | Confirm owner's database role | Decided (B2): retire after role verification | Code | Code rollback | Partially resolved |
| SEC-12 | Sales staff could act on any record | Record-ownership checks on every sales record route | Rules, route and coverage tests | — | Whether accounts/deals should also be per-rep | Code | Code rollback | Fixed and locally verified |
| SEC-13 | Integration notifications accepted unsigned requests | Fail closed on missing secret; signature checks; payment amounts re-verified | Unit tests with constructed signatures | Set E2–E5; confirm e-signature scheme | — | Code; E2–E5 | Set secret; never remove check | Fixed, awaiting verification |
| SEC-14 | Public listings exposed paid details and contacts | Public responses reduced to teaser fields | Route tests | — | — | Code | Add fields to the allowlist, not revert | Fixed and locally verified |
| SEC-15 | Contracts and order documents publicly accessible | Private storage with expiring links; legacy relocation script prepared (not run) | Unit tests; local storage harness | Deploy code, then M3; approve and run legacy relocation | Move old documents | Code → M3 | Code works with either setting; never make storage public again | Production action required |
| SEC-16 | Anonymous document uploads | Signed-in, record-scoped staff uploads only | Route tests | — | — | Code | Code rollback | Fixed and locally verified |
| SEC-18 | Scheduled jobs ran without authentication | Fail closed on missing secret; header-only secret | Unit tests | Set E1 **before** deploy | — | Code; E1 | Set secret; never remove check | Fixed, awaiting verification |
| SEC-19 | Staff passwords sent by email | No passwords in email; one-time setup link | Tests (email provider mocked) | **Change passwords previously emailed** | — | Code | Code rollback | Fixed and locally verified |
| TXN-01 | Staff could set payment state directly | Money fields admin-only with reason and audit; manual "mark paid" audited. Phase 0B (not yet merged): manual confirmation administrator-only, including workflows | Route and audit tests | — | Decided (B1): administrators only | Code | Code rollback | Partially resolved |
| TXN-02 | Some purchases never marked paid; duplicate processing | Verified payment marks purchase paid once; duplicate events ignored | Webhook and idempotency tests | — | — | Code | Code rollback | Fixed and locally verified |
| TXN-03 | Unsafe multi-step writes and permanent deletes | Atomic duplicate merge; every remaining financial delete archived first, restorably | Route tests; two local Postgres harnesses (incl. restore); delete scan | Apply M2 and M4 | Full soft delete is Phase 1 | M2; M4; Code | Archive table allows restore; never fall back to plain deletes | Production action required |
| OPS-01 | No error monitoring or alerting | Alerts for server errors, scheduled jobs, notifications and failed emails | Unit and coverage tests | Optional alert destination; confirm alerts in logs | Error-tracking provider (later) | Code | Code rollback (additive) | Fixed, awaiting verification |
| DEP-01 | Vulnerable dependencies | Framework and libraries upgraded | Audit: 0 advisories; build passes | — | — | Code | Code rollback | Fixed and locally verified |

**Totals:**
- Fixed and locally verified: 11
- Fixed, awaiting verification: 4
- Production action required: 6
- Partially resolved: 2
- Blocked: 0
- Unresolved: 0
- Total: 23

## Known residual risks (summary)

- The weaknesses stay **exploitable in production until deployment**, and the repository is public. See urgent containment in PHASE-0A-DEPLOYMENT-PLAN.md.
- Banking details are still stored in the platform database. Moving them to the payout processor is a later phase.
- Old private documents remain reachable by exact link until the relocation is approved and run.
- Some permanent deletes remain by design: rollback of a record created moments earlier, and regeneration of an unpaid order's lines.
- The database harnesses use a stand-in for the hosting platform, so each migration must be applied to a preview database first.
