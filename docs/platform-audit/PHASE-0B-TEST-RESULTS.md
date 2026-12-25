# Phase 0B: Test Results (sanitized)

*Run 2026-12-25 on branch `claude/phase-0b-owner-decisions-1798170288`, in an isolated environment with synthetic data. Nothing ran against production.*

## Engineering checks

| Check | Command | Result |
|---|---|---|
| Dependency installation | `pnpm install --frozen-lockfile` | Pass (lockfile unchanged) |
| Strict lint | `pnpm lint:strict` | Pass, 0 warnings |
| Type checking | `tsc --noEmit` | Pass |
| Unit and route tests | `pnpm test` | **1,377 passed, 0 failed, 0 skipped** (139 files) |
| Integration tests | Route-level tests run inside the same suite | Included above |
| End-to-end tests | None exist in this repository | Not applicable; see limitations |
| Production build | `pnpm build` | Pass ("Compiled successfully") |
| Production dependency audit | `pnpm audit --prod` | No known vulnerabilities |
| Full dependency audit (incl. developer tools) | `pnpm audit` | **No known vulnerabilities** (was 10: 2 critical, 5 high, 3 moderate, all in developer tooling). Fixed by same-major upgrades; see "Dependency remediation" below |
| Database test scripts | `scripts/phase0a/verify-rls-migration.sh` | **6 of 6 pass** |
| Payment file protection | `paymentIsolation.test.ts` with full Git history | Pass; the byte-for-byte checks ran (not skipped). **No protected baseline was changed in Phase 0B** |

## Test count history

| Point | Test files | Tests |
|---|---|---|
| Before Phase 0A | 107 | 1,011 |
| End of Phase 0A | 134 | 1,332 |
| Phase 0B, first round (previous baseline) | 137 | 1,359 |
| **Phase 0B, final** | **139** | **1,377** |

## New regression tests in Phase 0B

| Area | What is proven | Fails without the fix? |
|---|---|---|
| B1: sales order | Every non-administrator role is refused, before anything is read or written; the screen shows the control only to administrators | Yes (4 of 4 route tests fail on the old code) |
| B1: sales workflow | Directors and market leaders can no longer set "paid" or "partial"; other statuses still work; administrators can confirm and the change is recorded | Yes (2 tests fail on the old code) |
| B1: browser safety | No browser page imports the server-side module that holds the database administrator client | — |
| B2 | List off → grants nothing; database administrators unaffected; default unchanged; unconfirmed emails never admin; the log line never contains an email | — |
| B3 | Applying is refused without the separate approval flag, before any database access; the review file contains no links | — |
| B4: access rule | Approved locators get free access; pending or refused locators get no access and no payment prompt; admin grant and partner contract preserved; other roles unchanged | Yes (4 tests fail on the old code) |
| B4: guidance | Refused locators are not told they are "under review"; guidance never shows a price; the dashboard card and subscribe page follow the rule | — |

## New database test scripts

| Script | What it proves |
|---|---|
| Combined order | Applies all four updates in the recommended order to synthetic data, then again in **reverse order** (duplicate run). After each pass: all synthetic rows survive; each protection exists exactly once; the server can still change protected profile fields and remove an order line recoverably; a signed-in user can't read other profiles or raise their own role |
| Reverse order | Applies all four updates in reverse order on a fresh database: no hidden dependency between them |

Both scripts were checked to catch a real failure: with one update deliberately removed, the reverse-order script failed on the missing protection.

## Dependency remediation (final CI round)

The "Review dependency changes" check failed on this PR, and also on #835 and #836, because its full-tree audit found 10 advisories in developer tooling. All are resolved without overrides and without major-version changes. Only one line of `package.json` changes (the vite pin); the rest re-resolved within ranges the packages already declare.

| Package | Before | After | Advisories cleared |
|---|---|---|---|
| vite (direct) | 8.3.4 | 8.3.7 | 1 critical |
| cross-spawn (via eslint) | 7.0.6 | 7.1.2 | 1 critical, 2 high |
| brace-expansion (via eslint) | 1.1.18 | 1.1.22 | 2 high, 1 moderate |
| source-map-js (via Tailwind) | 1.2.1 | 1.3.0 | 1 high |
| minimatch (via typescript-eslint) | 10.2.6 | 11.0.24 | 2 moderate. typescript-eslint 8.72.0 → 8.77.0 (within `eslint-config-next`'s `^8.56.0`) declares `minimatch ^11` itself |

Side updates from re-resolution (same ranges): rolldown 1.2.14 → 1.2.19 (vite's bundler), postcss 8.5.31 → 8.5.35 (one copy), ignore 7.0.13 → 7.0.18, brace-expansion 5.0.12 → 5.1.6. Vite 8.3.7 also brings optional WebAssembly-only components, one of them a pre-release (`@emnapi` 2.0.0-beta). These install only on WebAssembly platforms, not on Linux CI or Vercel.

| Audit | Before | After |
|---|---|---|
| Full tree, critical / high / moderate | 2 / 5 / 3 | **0 / 0 / 0** |
| Production only | 0 | 0 |

After the upgrade, from a clean install: lint, types, 1,377 tests, build, the six database scripts and the payment-file checks all pass.

## Limitations
- **No end-to-end tests exist**, and the application was not run against a database. A local copy of the production authentication and storage services isn't available. The workflow statuses in PHASE-0B-RELEASE-READINESS.md reflect that.
- The database scripts use simplified copies of the affected tables, not the full production schema.
- Settings, third-party notifications (QuickBooks, PayPal, PandaDoc, Dwolla) and email delivery can only be verified in production.
