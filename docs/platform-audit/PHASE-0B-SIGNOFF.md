# Phase 0B: Sign-off Sheet (sanitized)

*Phase 1 may start only when every item marked **Required** is complete and the owner has signed below. Record results only: no secret values, customer details or log contents.*

## A. Engineering (complete)

| # | Item | Status |
|---|---|---|
| A1 | Phase 0A corrections merged (23 issues) | Done (PR #836) |
| A2 | B1–B4 implemented with regression tests | Done (Phase 0B pull request) |
| A3 | Full local verification (tests, lint, types, build, audit, database scripts) | Done: 1,377 tests passed; 6/6 database scripts passed |
| A4 | Migration order, re-run safety and data preservation tested locally | Done |
| A5 | Restricted runbook, read-only check and owner action center prepared | Done (outside the repository) |

## B. Production verification (Required: not started)

| # | Item | Result | Who / date |
|---|---|---|---|
| B1 | Production domain serves the expected `main` commit | | |
| B2 | All required settings present (names checked, values never displayed) | | |
| B3 | Scheduled jobs running since the deploy | | |
| B4 | Payment notifications accepted (QuickBooks, PayPal) | | |
| B5 | E-signature notifications accepted (PandaDoc) | | |
| B6 | Payout notifications accepted (Dwolla) | | |
| B7 | Email delivery healthy; no failed-send alerts | | |
| B8 | Error and alert trend reviewed | | |
| B9 | Database backups confirmed; at least two people have database admin access | | |
| B10 | Read-only database check run; M1–M4 state recorded | | |
| B11 | M4 applied and verified (approval needed) | | |
| B12 | M2 applied and verified (approval needed) | | |
| B13 | M1 applied and verified (approval needed) | | |
| B14 | M3 applied and verified (approval needed) | | |
| B15 | Spot checks pass: remove an order line, open a document, admin area opens | | |
| B16 | Any refused payment or e-signature events listed and decided (resend needs approval) | | |

**Progress: 0 of 16.**

## C. Owner containment (Required)

| # | Item | Result | Date |
|---|---|---|---|
| C1 | Exposed Yelp key revoked | | |
| C2 | Repository made private | | |
| C3 | Previously emailed staff passwords changed | | |
| C4 | Privileged accounts reviewed | | |
| C5 | QuickBooks company confirmed | | |
| C6 | Legal advice on the earlier banking-detail exposure | | |

**Progress: 0 of 6.**

## D. Phase 0B release (Required before Phase 1)

| # | Item | Result | Date |
|---|---|---|---|
| D1 | Phase 0B pull request reviewed and approved by the owner | | |
| D2 | Internal messages shared (B1, optional B4) | | |
| D3 | Pull request merged and production deployment confirmed | | |
| D4 | After release: a director cannot mark paid; an admin can; a pending locator sees guidance and no price | | |
| D5 | Admin roles confirmed, then legacy list switched off (preview, then production) | | |

**Progress: 0 of 5.**

## Owner sign-off

I confirm that sections B, C and D are complete, that Phase 0A and Phase 0B are verified in production, and that Phase 1 may begin.

Name: ______________________  Date: ______________

**Current status: NOT SIGNED. Production verification has not started.**
