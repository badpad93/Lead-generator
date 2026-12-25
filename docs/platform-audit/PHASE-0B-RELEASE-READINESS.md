# Phase 0B: Release Readiness (sanitized)

*2026-12-25. Exact settings names, log searches, database check queries and navigation steps are in the restricted runbook, outside this repository.*

## 1. Production reconciliation

Checked from GitHub records only. **Production was not probed.**

| Question | Evidence available | Status |
|---|---|---|
| What is on `main`? | `e53e8a4d`, which includes Phase 0A (PR #836) and the coffee notice (PR #835) | **Verified** |
| Did the hosting provider deploy it? | Two production deployments reported complete at about 03:05 UTC on 25 Dec. The previous one was 30 Oct | **Verified (reported by the provider)** |
| Is that version serving the production domain? | Not visible from GitHub | **Unverified** |
| Required settings present? | Not visible | **Unverified** |
| Database updates M1–M4 applied? | No record either way | **Unverified** |
| Scheduled jobs, payment and e-signature notifications healthy since the deploy? | Not visible | **Unverified** |

**Why this matters:** the merged code expects two database functions (from M2 and M4). If they are missing:
- removing a line from a sales order fails safely;
- deleting a draft order, a time entry or a commission rule fails safely;
- the duplicate-lead merge fails safely.

In each case nothing is lost, but staff can't complete the action.

The merged code also refuses scheduled-job calls and integration notifications when their settings are missing. That is safe, but it stops those functions.

## 2. Administrator verification checklist (summary)

The detailed steps are in the restricted runbook. **Never paste secret values anywhere: check names only.**

**Hosting (Vercel)**
- Which deployment is current for production, and which commit it is.
- The production domain points at that deployment.
- Each required setting exists (the restricted list has the names).
- Scheduled jobs: no failures since the deploy.
- Payment notifications (QuickBooks, PayPal): no refusals since the deploy.
- E-signature notifications (PandaDoc): no refusals since the deploy.
- Operational alerts: count of alert lines since the deploy.
- Application error trend compared with the week before.

**Database (Supabase)**
- Run the restricted read-only check. It reports, for each of M1–M4, whether it is present.
- Backups: confirm automatic backups are on and note the most recent one. If point-in-time recovery is available, confirm it is enabled.
- At least two people hold administrator access to the database dashboard (recovery access).
- Storage: which buckets are public.

**Integrations**

| Integration | What to confirm |
|---|---|
| QuickBooks | The connected company is the business's own; recent payment notifications were accepted |
| PayPal | Recent notifications were accepted; list any that were refused |
| PandaDoc | Recent completions were accepted; list any that were refused |
| Dwolla | Payout status updates were accepted |
| Email (Resend) | Recent emails delivered; no alert lines for failed sends |
| Google Places (Lead Generator) | Searches work for an approved locator and for a staff user |
| Yelp | The exposed key is revoked; any feature using it has a new key or is switched off |

## 3. Database update readiness

| Update | Purpose | Depends on | Safe to re-run | Data change | Recovery |
|---|---|---|---|---|---|
| **M1** access rules | Limits who can read or change profiles and sensitive tables | Nothing | Yes (tested) | None | Add a narrow rule for any legitimate screen that breaks. **Never restore the old open rules** |
| **M2** safe lead merge | Merge duplicate leads without losing history | Nothing | Yes (tested) | Adds one table | The merge refuses safely if anything is wrong |
| **M3** private documents | Makes the document buckets private | Phase 0A code live (code is already merged) | Yes (tested) | Flips public flags only | Generate fresh links; never make the buckets public again |
| **M4** recoverable delete | Every delete keeps a restorable copy | Nothing | Yes (tested) | Adds one table | Deletes refuse safely if anything is wrong; copies are never dropped |

**Recommended order now that the code is live:**
1. **M4 and M2**, which restore the blocked actions;
2. **M1**;
3. **M3**.

Local tests prove any order works, including running an update twice. Each update must still be applied to a **preview database first**.

### Decision table

| Production state found | Decision |
|---|---|
| **No updates applied** | Apply in the recommended order, each preview-tested first. Until M4 is applied, tell sales staff that removing order lines is temporarily unavailable |
| **Some updates applied** | Apply only the missing ones, in the recommended order. Re-running one is harmless but unnecessary |
| **All updates applied** | No database work. Complete the functional checks and sign off |
| **Update history unavailable** | Rely on the read-only check, which inspects what exists rather than what was recorded |
| **State inconsistent** (an update partly present) | Stop. Re-apply that update on a preview copy of the production schema first. The updates are written to complete a partial state safely. Escalate if the check still disagrees |
| **Application ahead of database** (the likely current state) | Treat M4 and M2 as urgent, because they restore blocked staff actions. Then M1, then M3. No code rollback is needed: the code fails safely without them |

**No update has been applied to production.** Each needs separate owner approval.

## 4. Business workflow status

Key:
- **PARTIALLY VERIFIED**: the logic or access rule is covered by automated tests with synthetic data, but it hasn't been run end to end.
- **REQUIRES PRODUCTION VERIFICATION**: no meaningful local check is possible.

No workflow is marked PASS, because no end-to-end run against a real database was possible. **Every workflow below also needs a production check before sign-off.**

| Workflow | Status | Evidence and notes |
|---|---|---|
| Customer registration | PARTIALLY VERIFIED | Tests block self-granted privileged roles. The sign-up itself runs on the authentication provider |
| Customer login | REQUIRES PRODUCTION VERIFICATION | Redirect safety is tested; login itself runs on the authentication provider |
| Password recovery | REQUIRES PRODUCTION VERIFICATION | Runs on the authentication provider |
| Operator onboarding | REQUIRES PRODUCTION VERIFICATION | Not changed in Phase 0B |
| Locator onboarding | PARTIALLY VERIFIED | B4 guidance tests |
| Locator approval | PARTIALLY VERIFIED | Access-rule tests. The approve button flow itself was not changed |
| Supplier onboarding | REQUIRES PRODUCTION VERIFICATION | Not changed |
| Coffee customer login | REQUIRES PRODUCTION VERIFICATION | Not changed. Coffee changes from PR #835 are intact on this branch |
| Coffee ordering | PARTIALLY VERIFIED | Pricing, minimum-order and invoice-retry tests. The invoice is created in QuickBooks |
| Equipment purchasing | PARTIALLY VERIFIED | Checkout and payment-isolation tests. The payment runs through an external provider |
| Financing application submission | PARTIALLY VERIFIED | Financing link and reference tests |
| Location requests | PARTIALLY VERIFIED | Request and public-listing tests |
| Location submissions | REQUIRES PRODUCTION VERIFICATION | No specific tests |
| Order creation | PARTIALLY VERIFIED | Order and agreement-to-order tests |
| Order modification | PARTIALLY VERIFIED | Payment and amount fields are administrator-only, with a reason |
| Sales order line removal | PARTIALLY VERIFIED | Passes locally with M4. **Expected to be blocked in production until M4 is applied** |
| Draft order management | PARTIALLY VERIFIED | Delete-protection tests and the M4 test script |
| Duplicate lead management | PARTIALLY VERIFIED | M2 test script. Blocked in production until M2 |
| Commission management | PARTIALLY VERIFIED | Recoverable commission-rule delete tests |
| Document generation | PARTIALLY VERIFIED | PDF tests |
| Document access | PARTIALLY VERIFIED | Expiring-link tests and the storage test script |
| Payment confirmation | PARTIALLY VERIFIED | B1 tests and webhook verification tests. Production settings needed |
| Payout administration | PARTIALLY VERIFIED | Masking and audit tests |
| Agreement workflows | PARTIALLY VERIFIED | Extensive agreement tests. E-signature completion depends on a production setting |
| Scheduled reminders | REQUIRES PRODUCTION VERIFICATION | Job authentication is tested; whether jobs run depends on a production setting |
| Email notifications | PARTIALLY VERIFIED | Failure alerts and masking tests. Delivery happens through Resend |

**Totals (26):** PASS 0, FAIL 0, PARTIALLY VERIFIED 19, REQUIRES PRODUCTION VERIFICATION 7, NOT IMPLEMENTED 0.

## 5. Repository visibility

The owner has decided to make the repository private. Only a repository administrator can do it.

| Dependency | Effect of going private |
|---|---|
| Hosting (Vercel) | The repository is owned by a personal account, so deployments keep working. Confirm one preview deploy afterwards |
| GitHub Actions (CI) | Private repositories use a monthly free-minutes allowance. Check usage after the first month |
| CodeQL scanning | Needs GitHub Advanced Security (or GitHub Code Security) on a private repository. Without it, the scan can't upload results and the check will fail. **Owner decision:** buy the add-on, or accept the failing check, which is safer than deleting it |
| Native dependency review | Needs the dependency graph, plus Advanced Security on a private repository. When it is unavailable, the workflow skips over it |
| Full dependency audit | **Unaffected.** It runs on every pull request, every push to `main` and weekly. It covers production and development packages and fails on high or critical findings. This is the check that keeps working after the repository goes private |
| Forks | There are none today, so no public copies exist on GitHub. Clones made by others while the repository was public can't be recalled |
| Previously published audit text | Earlier commits contain the detailed audit. Going private hides it. Removing it from history would need a separate, approved history rewrite. **Not done** |
| Website | Nothing on the website loads files from the repository |

### Repository settings for an administrator (GitHub)
- **Why native dependency review is unavailable today:** the dependency graph is not enabled ("Dependency review is not supported on this repository. Please ensure that Dependency graph is enabled").
- **To enable it:** repository **Settings → Code security** (or "Security & analysis") → **Dependency graph → Enable**. Also enable **Dependabot alerts**, which are free on private repositories too.
- **After going private:** native dependency review and CodeQL need the paid Advanced Security or Code Security add-on. The full dependency audit and the main test suite keep working without it.

## 6. Release decision

**READY WITH SPECIFIED CONDITIONS** for the Phase 0B pull request. The conditions:
1. The owner reviews and approves the pull request. Merging deploys it automatically.
2. Before merging, an administrator completes the read-only production checks (section 2), so the effect of the release can be told apart from existing problems.
3. The owner shares the internal messages in PHASE-0B-CUSTOMER-IMPACT.md before release, especially to sales leadership (B1) and to pending locators if the owner wishes (B4).
4. Before merging, check the number of pending locators who lose free access. The read-only check reports it.

B1–B4 need no database change, so the release does not depend on M1–M4. **Production security sign-off remains BLOCKED** until production verification is complete.
