# Phase 0B finalization and Phase 1 readiness

Status as of 26 December 2026. Security-sensitive detail (database findings, migration packets, account review) lives only in the owner's restricted folder, not in this repository.

## 1. Phase 0B status

| Item | State |
|---|---|
| B1–B4 owner decisions (PR #838) | Merged 26 Dec 02:09 UTC and **deployed** (production deploy READY, no runtime errors in the following hour) |
| Phase 0B database migrations M1–M4 | Prepared and verified locally. **Not applied in production**; each needs separate owner approval |
| An additional access-control migration (M5) | Prepared and verified locally. **Not applied**; details restricted |
| Native "dependency-review" check | **Outstanding exception, not passing.** GitHub's dependency graph is disabled for the repository, so the check cannot run. The separate audit job runs and passes. Fix: the owner enables the dependency graph (repository Settings → Code security). This check is not reported as passing anywhere |

## 2. Migration readiness (summary)

- Recommended order: M1 together with M5, then M3, M4, M2 (customer-data protection first).
- Verified on a throwaway local PostgreSQL rebuilt from the production schema shape with synthetic rows. Checked: account preservation, guest / customer / pending locator / sales / service access, signup roles, private documents, the archive and restore path, the merge path, and re-running every migration twice.
- Mutation checks: removing any single migration makes its own assertions fail.
- Rollback is fix-forward only. No step restores an unsafe access policy.

## 3. End-to-end workflow tests

New local, isolated Playwright suite (`e2e/`, see `e2e/README.md`). The real app runs against an in-memory stand-in for the database, auth and storage, with synthetic personas. Outbound network is blocked in both the server and the browser, and payment, email and accounting providers are unconfigured. **40 of 40 pass.**

| Area | Covered |
|---|---|
| Guest | 9 public pages load; 4 account areas redirect to sign-in |
| Login / recovery / profile | Wrong password refused; established operator reaches dashboard; incomplete profile sent to completion; recovery email requested and captured (never sent) |
| Registration | Self-service role kept; a staff role cannot be self-assigned; duplicate email refused |
| Locator (B4) | Approved locator opens the Lead Generator; pending and rejected locators are redirected with the right message |
| Navigation | Admin area only for admins; sales workspace only for sales staff |
| Payment authorization (B1) | Sales rep and sales leadership refused (order unchanged); admin can confirm; signed-out refused; rep keeps non-payment actions |
| Location requests | Guest request recorded as a lead; incomplete request rejected |

**Not yet covered**, but the framework supports them: equipment checkout with mocked payment, coffee ordering, financing, agreements and document access, admin locator approval screen, sales-order creation. There is no "supplier" account type in the product today; that persona is a plain account used to prove it gets no staff access.

## 4. Regression

| Check | Result |
|---|---|
| Lint (strict, 0 warnings) | Pass |
| Typecheck | Pass |
| Unit tests | 1,377 / 1,377 pass |
| Production build | Pass |
| Local database harnesses (8) | Pass |
| E2E | 40 / 40 pass |

## 5. Phase 1 backlog (prioritised, not started)

| # | ID | Problem | Prior fix | Remaining work | Impact | Depends on | Effort |
|---|---|---|---|---|---|---|---|
| 1 | REG-06 | Emailed token links (agreements, coffee proposals and tracking, partner invites) ask the recipient to log in | None | Make token pages public, add noindex, confirm token expiry and single use | Lost signatures and coffee deals | — | S |
| 2 | REG-07 + ONB-01 | Email signups create no CRM lead and no welcome email; admins are not alerted to new locators | ONB-01 about half done (status display, Lead Generator gate) | Server-side lead + welcome + admin alert at signup; one shared locator guard for all locator APIs | Every email signup missing from sales follow-up; locators wait unnoticed | Staff assignee setting (B2) | S |
| 3 | REV-01 | Lead Generator: paid access never expires; renewals never invoice; no search quota | B4 gate only | Per D6: free, metered quota; remove or fix the paid path; usage table | Unbounded map-search cost; lost renewals | D6, quota number, migration | M |
| 4 | REV-03 | Location requests never reach the placement marketplace since the deposit was removed | None | Publish to the marketplace at intake (idempotent) and backfill | Placement revenue depends on manual work | Owner: publish at intake or after review | S |
| 5 | REV-02 | "$29.99/mo featured" buttons lead to a disabled checkout | None | Per D7: remove prompts, keep admin-managed featured | Broken purchase button, trust | D7 | S |
| 6 | TXN-02 | Smart cooler payment tracking | **Fixed and deployed** (balance-checked, idempotent) | Backfill older purchases; alert on partial payments; add to reconciliation | Fulfilment delays only | QuickBooks read access | S |
| 7 | REV-05 | Fees differ by purchase path (about 8.05% vs 7.9% vs none vs 15%) | None | Per D3: one pricing function on every path; fix rate formula; confirm price units | Same product priced differently | D3 | S (formula) / L (full) |
| 8 | ONB-06 | Existing customers applying for financing as guests get an error and lose their answers | None | Save the application against the account and email a sign-in link (or resume after login) | Drop-off in a high-value funnel | Owner: approach | S–M |
| 9 | ANA-01 | No working conversion tracking or lead source capture | None | First/last-touch capture, stored on leads; server-side event log; instrument funnels | Marketing spend cannot be measured | Migration, consent copy, items 2 and 8 | M |

Each item's acceptance criteria and tests are in the restricted packet. Owner decisions D3, D6 and D7 are still recorded as recommendations, not decisions.

## 6. Recommendation

Phase 0B code is live. Phase 1 can start once (a) the owner approves and applies M1 and M5 at minimum, (b) the repository is private so the prepared work can be pushed, and (c) D3, D6 and D7 are decided. Items 1, 2 and 4 need no further decisions beyond (c) and the REV-03 publish point.
