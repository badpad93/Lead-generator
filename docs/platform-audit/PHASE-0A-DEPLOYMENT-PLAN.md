# Phase 0A: Staged Deployment Plan (sanitized)

**Status update (2026-12-25):** the Phase 0A code was merged to `main` and Vercel reports a completed Production deployment (about 03:05 UTC). **Production verification has not been done.** The database migrations, production settings and the verification checklist are unconfirmed. The stages below were written for a not-yet-deployed release. They are now carried out as **Phase 0B (production reconciliation)**, following a restricted runbook held outside this repository. Production is not to be described as secure until Phase 0B is signed off.

Owner decisions B1–B4 are implemented on a separate branch, which is not merged or deployed.

Original note: this plan puts customer protection first and keeps disruption small. Exact verification queries are in the restricted runbook.

## Stage 0: Urgent containment (now; no code deployment)

Done by an authorized administrator. Details are in PHASE-0A-OWNER-ACTIONS.md.

1. **U1:** revoke the exposed Yelp key.
2. **U4:** change passwords that were sent by email.
3. **U5:** review privileged accounts.
4. **U6:** confirm the QuickBooks company.
5. **U2:** store the restricted audit securely, and decide on repository visibility.
6. **U7:** legal review.

## Stage 1: Preview environment

1. Create a **preview database branch** and apply, in order:
   - **M1:** `20261101000000_phase0a_rls_hardening.sql`
   - **M2:** `20261101000100_phase0a_safe_lead_merge.sql`
   - **M4:** `20261101000200_phase0a_deleted_record_archive.sql`
2. Set E1–E5 (E6 optional) in the **Preview** environment.
3. Deploy the branch as a preview, and apply **M3** (`20261101000500_sec15_private_document_buckets.sql`) to the preview database.
4. Smoke-test with synthetic accounts only:
   - signup and roles;
   - profile edits;
   - signed-out public pages;
   - sales record scoping;
   - scheduled jobs with and without the secret;
   - QuickBooks **sandbox** reconnect;
   - duplicate-lead merge;
   - deleting a draft order and restoring it from the archive;
   - a private document opening through an expiring link;
   - the payout screen reveal, plus confirming the audit entry;
   - a payout email showing a masked account.

No real payments, customer emails or external transactions.

## Stage 2: Production database containment (quiet hour)

| Step | What | Why here |
|---|---|---|
| 2a | Apply **M1** and run its verification checks | Works with the **current** live code, and closes the largest exposure first |
| 2b | Run owner action A1 (reissue signing links if the unsafe rules were live) | Depends on 2a |
| 2c | Apply **M2** and **M4** | Additive; unused until the code ships |

## Stage 3: Code deployment

1. Confirm E1–E5 are set in **Production**.
2. Merge PR #836 → production deployment. The CI checks must pass first: audit, lint, types, tests with full history, build.
3. Immediately run the post-deploy checks:
   - one scheduled job run manually returns success;
   - public operator profiles contain no payout fields;
   - an admin reconnects QuickBooks;
   - a test signup gets the expected role;
   - `[ops-alert]` log entries are watched.

## Stage 4: Document privacy

1. Apply **M3** (private document storage) **after** the code is live. The new code issues expiring links; applying M3 earlier would break document links.
2. With owner approval (B3): run the legacy relocation script, dry run first. It copies old private documents to private storage and updates their records, and **deletes nothing**. Removing the public copies afterwards is a separate approved step.

## Stage 5: Follow-through

- Watch alerts for 48 hours.
- Act on decisions B1, B2 (after A2) and B4.
- Record the production verification results in PHASE-0A-TEST-RESULTS.md.
- **Production is considered secure only when** Stage 0 is complete, M1–M4 are verified, and the Stage 3 checks pass.

## Rollback (security controls are preserved)

**Rule:** no rollback restores an unrestricted database rule, makes storage public, removes a signature or secret check, or falls back to plain deletes. Problems are fixed **forward**.

| Area | Symptom | Response |
|---|---|---|
| Code deployment | Unexpected errors | Promote the previous deployment (instant). M1, M2 and M4 can stay; the previous code works with them. Fix forward |
| M1 access rules | A legitimate screen can't read data it needs | Add a narrow, owner-scoped rule for that case. Never restore the old rules |
| M1 protected-field guard | A legitimate server update is refused | It shouldn't happen, because server writes are exempt. Correct the caller. Last resort: temporarily disable only the guard while the application checks stay active |
| M2 / M4 | Merge or delete refused | The routes refuse safely (nothing changes). Every merge and delete keeps a full, restorable record |
| M3 storage | A document link fails | Generate a fresh link (the app does this on view). Never make storage public again |
| Missing secret | A job or notification returns an error | Set the secret. Never remove the check |
| QuickBooks | Connection can't be verified | Sign in as an admin and retry. To switch companies, disconnect first |

## Publishing status (Decision 2)

- **Coffee PR #835:** contains only the coffee delivery notice and no security material.
- **Remediation PR #836:** public, because the repository is public.
  - The detailed audit was pushed to it on 2026-12-24 at the owner's request, and has since been removed from the branch and replaced by these sanitized documents.
  - **Earlier commits on the branch still contain the detailed audit.** Removing them requires either rewriting the branch history (a force push, which needs owner approval; it doesn't remove copies already fetched or cached) or making the repository private (U2).
- **The restricted audit is not stored in any repository.** The only durable copy is the owner's archive.
