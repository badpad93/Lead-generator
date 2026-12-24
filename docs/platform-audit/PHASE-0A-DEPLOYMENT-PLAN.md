# Phase 0A — Deployment Plan

**Current state: nothing is deployed.** All changes are commits on branch `claude/phase-0a-remediation` in this working environment. The branch has not been pushed to GitHub or opened as a pull request. No production database, configuration or credential has been touched.

## 1. Pre-deployment checklist

1. Owner actions O1–O5 started (PHASE-0A-OWNER-ACTIONS.md). O3 tells us how exposed production was.
2. Environment variables E1–E5 confirmed present in Vercel **Production and Preview** (E6 optional).
3. Branch pushed and a pull request opened against `main`. CI must be green: audit, lint, typecheck, tests, build.
4. A reviewer reads the diff, especially:
   - the two migrations;
   - `src/app/api/quickbooks/oauth/**`;
   - `src/app/api/webhooks/**`;
   - `src/app/api/sales/**` (SEC-12);
   - the storage changes (SEC-15).

## 2. Order of rollout

The order makes every step safe on its own.

| Step | What | Why this order |
|---|---|---|
| 1 | **Preview deployment** of the branch against a **Supabase branch/preview database** with D1–D3 applied | Proves code + migrations together without touching production |
| 2 | Smoke test on preview (§4) | — |
| 3 | **Apply D1 (RLS hardening) to production** in the Supabase SQL editor during a quiet hour. Run the verification queries in the migration footer and save the output | The current production app works with D1 applied: the server uses the service role, and the browser only reads its own role, active pricing tiers and public requests. So D1 can go first and closes the largest exposure immediately |
| 4 | **Apply D2 (lead merge)** | Additive. Unused until the new code ships |
| 5 | **Deploy the code to production** (merge PR → Vercel) | Fixes signup/role escalation, public API leaks, QuickBooks OAuth, webhooks, crons, sales scoping, redirects, monitoring, dependencies |
| 6 | **Apply D3 (storage privacy)** after the code is live | The new code generates signed links for private documents; making buckets private before that would break document links |
| 7 | Post-deploy verification V1–V6 (owner actions doc) | — |
| 8 | Watch `[ops-alert]` logs / the alert channel for 48 h | — |

## 3. Rollback procedures (security controls are preserved)

**Rule:** a rollback never re-creates a policy with `USING (true)` for PUBLIC, never re-opens a public API field, and never disables signature checks. Problems are fixed **forward** (by adding the missing narrow permission), not by reverting the protection.

| Area | Symptom | Rollback / forward fix |
|---|---|---|
| Code deploy (any) | Unexpected errors after deploy | In Vercel, promote the previous production deployment (instant). D1/D2 stay applied: the previous code works with them (§2 step 3). Then fix forward on the branch |
| D1 RLS hardening | A browser feature can't read a table it legitimately needs | Add a **narrow** policy for that table and operation, e.g. `create policy ... for select to authenticated using (owner_id = auth.uid())`. Don't drop the guard trigger or restore the old policies |
| D1 guard trigger | A legitimate **server** write to `profiles` is rejected | It shouldn't happen (the service role and direct SQL are exempt). If it does, the request isn't using the service role: fix the caller. As a last resort, `alter table public.profiles disable trigger phase0a_profiles_guard;` temporarily, with the API-level allowlists still active, then re-enable |
| D2 lead merge | Merge errors | The route already refuses safely. Every merge is recorded in `sales_lead_merges` (full snapshot + exact repointed rows) and can be reversed by re-inserting the snapshot and repointing the listed rows |
| D3 storage | A document link fails | Generate a fresh signed URL (the app does this on read). Don't make the bucket public again. See SEC-15 notes for previously stored public URLs |
| Cron/webhook 500 after deploy | Secret not set | Set the env var (E1–E5) and redeploy. Don't remove the check |
| QuickBooks connect fails | "could not be verified" | Sign in to the admin page again (cookie session), then retry. To switch companies, Disconnect first |
| PandaDoc 401 | Signature scheme mismatch | Align the shared key / signature location in PandaDoc, or adjust only *where* the signature is read (forward fix) |

## 4. Smoke tests (preview, synthetic accounts only)

1. Email signup as Operator, Locator and Location Manager → correct role. A crafted signup with `role: "admin"` → operator.
2. Profile edit saves contact fields. A role change to `placement_partner` is ignored.
3. Signed-out: `/api/operators`, `/api/operators/<id>`, `/api/requests`, `/api/routes` contain no payout fields or seller contacts.
4. Login with `?redirect=https://example.com` lands on `/dashboard`.
5. Sales rep A can't open or act on rep B's order or lead by URL (403).
6. Run each cron manually in Vercel with the secret → 200. Without it → 401.
7. QuickBooks **sandbox** reconnect from the admin page works. A different realm without confirmation is refused.
8. Admin "merge duplicate leads" on synthetic duplicates: children move, a snapshot row exists.
9. A private document opens through a signed link. The old public URL no longer lists the bucket.

No real payments, customer emails or external transactions are part of these tests.

## 5. Production verification sign-off

Production is **not** considered secure until:
- V1–V6 pass;
- O1 (key revoked) and O4 (privileged accounts reviewed) are done;
- the D1 verification queries return no rows.

Record the results in `PHASE-0A-TEST-RESULTS.md` §Production.
