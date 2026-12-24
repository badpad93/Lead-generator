# Vending Connector — Platform Diagnostic (Complete)

All 18 audit documents combined into one file, in order. Read-only audit: no application code, data, permissions or deployments were changed.

## Contents

- [00 — Executive Summary](#00--executive-summary)
- [01 — Platform Inventory](#01--platform-inventory)
- [02 — Public Access and Registration Strategy](#02--public-access-and-registration-strategy)
- [03 — Account Type Inventory](#03--account-type-inventory)
- [04 — Role and Permissions Matrix](#04--role-and-permissions-matrix)
- [05 — Current User Journeys](#05--current-user-journeys)
- [06 — Recommended User Journeys](#06--recommended-user-journeys)
- [07 — Dashboard and Navigation Design](#07--dashboard-and-navigation-design)
- [08 — Onboarding Redesign](#08--onboarding-redesign)
- [09 — Access Control and Data Isolation](#09--access-control-and-data-isolation)
- [10 — Product Simplicity Review](#10--product-simplicity-review)
- [11 — First-Principles Review](#11--first-principles-review)
- [12 — Revenue and Conversion](#12--revenue-and-conversion)
- [13 — Technical Health](#13--technical-health)
- [14 — Implementation Roadmap](#14--implementation-roadmap)
- [15 — Testing and Acceptance Criteria](#15--testing-and-acceptance-criteria)
- [16 — Decisions Required](#16--decisions-required)
- [17 — Master Issue Register](#17--master-issue-register)


---

# 00 — Executive Summary

**Vending Connector platform diagnostic.** Read-only audit of branch `claude/bold-wright-nth8oc` (main + coffee delivery notice). No application code, data, permissions or deployments were changed.

## How to read this audit

- **Verified:** read in source and re-checked by the lead auditor.
- **Reviewer-verified:** read in source by one of seven parallel reviewers.
- **Inferred:** a reasoned conclusion, not observed.
- **Unverified:** needs production access, which this audit deliberately did not use.

**Limits.**
- No production database, logs, analytics, or Vercel/Supabase dashboards were accessed.
- Live RLS state, data volumes, real conversion rates and performance are therefore **unknown**.
- Public pages were rendered locally with placeholder credentials. Signed-in screens were reviewed in code.
- Checks run:
  - `tsc`
  - `eslint`
  - `vitest`: 107 files, 1,011 tests, all pass
  - production build: passes
  - `pnpm audit --prod`: 16 advisories

## 1. Executive summary

Vending Connector is a **broad, real, revenue-capable platform**:
- equipment sales
- a location marketplace with locators
- a wholesale coffee program with operator-branded ordering pages
- SBA and fintech financing intake
- a sales CRM with commissions
- order fulfilment workflows
- payouts

It runs on 485 API routes, 192 pages, 189 tables and nine integrations, with **solid individual modules** (QuickBooks invoicing, workflow engine, coffee commerce, a tested assistant behind a flag). The codebase builds cleanly and the unit suite passes. **A rewrite is not justified.**

Three problems stop it from becoming the marketplace you describe:

1. **Security is not at a level the business can operate on.**
   - Anyone can create an **admin** account through the public signup API.
   - A database policy appears to let **any visitor edit any profile**. It is in the migrations; whether it is live is unverified.
   - Operators' **bank routing and account numbers** are returned by a public API.
   - The QuickBooks connection can be **replaced by a stranger**.
   - Two routes take identity from a header the caller writes.

   These are fixable in days and should be fixed before anything else.

2. **There is one undifferentiated product, not a set of focused ones.**
   - A single `role` column does five jobs, and there is no concept of an organization.
   - Every signed-in user gets the same navigation, the same dashboard (mostly advertising) and the same primary button.
   - Coffee customers are stored as operators. Locators exist in three incompatible forms. Suppliers have no navigation.
   - Your six-month benchmark (a locator, coffee customer and operator never needing to understand each other) is **failed today**.

3. **The front door works against account creation.**
   - Signed-out visitors land on a **placeholder smart-cooler page**; the platform homepage never renders.
   - 161 of 192 pages, including How it works and Pricing, sit behind a login wall, while several APIs leak the data those walls protect.
   - Signup asks 12 questions, including a mailing address, and then loses the visitor's intent.
   - There is **no analytics**, so none of this is measured.

**Your proposed direction** (simple signup → "What brings you here?" → personalized workspaces) is **right**, and the codebase can support it with a staged migration. I recommend three amendments:
- one Operator workspace with new/established modes, not two;
- coffee as a program inside a Business workspace, not its own;
- Sales and Admin as departments of one Staff console.

That gives **5 customer workspaces + 1 staff console**.

## 2. Platform scorecard

**Grading scale.**

| Score | Meaning |
|---|---|
| 95–100 | Exceptional |
| 90–94 | Excellent |
| 80–89 | Strong |
| 70–79 | Functional, needs meaningful work |
| 60–69 | Significant deficiencies |
| 40–59 | Major restructuring recommended |
| 0–39 | Critical deficiencies |

**Confidence:** H = strong source evidence · M = source evidence with gaps · L = largely unverified.

| # | Category | Score | Weight | Conf. | Evidence and rationale |
|---|---|---|---|---|---|
| 1 | Public website effectiveness | **25** | 5 | H | Signed-out `/` → placeholder smart-cooler page; 6/9 nav and 8/11 footer links hit a login wall; placeholder stats and a second brand live; no public path for a business wanting vending (02, 10) |
| 2 | Registration strategy | **25** | **10** | H | 12 inputs (10 required) incl. address; "Employee" option broken; no coffee/business/supplier intent; intent lost across verify/OAuth; welcome email and CRM lead never created for email signups (02 §7, 05) |
| 3 | Lead generation | **30** | 4 | M | Several capture forms exist (request-location, financing, coffee), but gated content offers no value-wall context, guest buyers get no account, request-location no longer feeds placement, no attribution (12) |
| 4 | Account segmentation | **20** | **10** | H | One `role` column, no organizations, 9 side mechanisms, coffee buyers typed as operators, locator modelled 3 ways (03) |
| 5 | Role-specific functionality | **40** | 4 | M | Real role features exist (locator submissions, storefronts, CRM, supplier listings) but are scattered and reachable by the wrong roles (01, 04) |
| 6 | Onboarding | **30** | **10** | H | Global address gate; no lifecycle reminders; locators re-pended on edit and shown wrong status; supplier rejection reasons never shown; coffee application auto-approves (05, 08) |
| 7 | User experience | **30** | 3 | H | Duplicate location flows; financing asks felony questions first; dashboard is advertising; no next step anywhere (10) |
| 8 | Visual design | **50** | 2 | M | Clean type and cards; undermined by 4+ themes, two brand greens, empty-looking sections (10 §3) |
| 9 | Navigation simplicity | **30** | 3 | H | 12 visitor / 18–20 member targets, identical for all roles; admin 23 ungrouped entry points; CRM 22 flat items (07) |
| 10 | Mobile experience | **40** | 2 | M | No overflow; usable drawer; floating button covers fields on every page; wordmark missing; 7,563px homepage (rendered) |
| 11 | Marketplace functionality | **40** | 3 | M | Listings, requests, P2P, placement contracts all function in code, but five overlapping location models split supply; Featured broken; seller contacts leak (12, 11) |
| 12 | Operator experience | **40** | 3 | M | The most served type, but scattered across ~10 top-level pages with no workspace; auto-published listing with fake defaults |
| 13 | Locator experience | **30** | 3 | H | Three locator systems, two onboardings, status bugs, no reliable approval alerts, payout data handled insecurely |
| 14 | Coffee tenant experience | **50** | 3 | M | Coherent ordering, tracking and storefronts; three palettes; invite-only storefront; customers typed as operators; no standing orders |
| 15 | Administrative experience | **35** | 2 | H | 5,024-line admin page, no overview or queue, maintenance tools beside Users; CRM mixes HR with selling |
| 16 | Access control | **15** | **10** | H | Self-serve admin signup; client-header identity; denylist role changes; 88% of routes bypass RLS with app checks only; sales detail routes unscoped (09) |
| 17 | Data isolation | **20** | 5 | M | PUBLIC `profiles` policy in migrations; 41 tables without RLS; public buckets for contracts; bank details public. Live state unverified, so medium confidence (09) |
| 18 | Technical architecture | **42** | 3 | H | Sound stack and good modules; no auth layer, no DB types, schema not rebuildable, heavy duplication (13) |
| 19 | Performance | **45** | 1 | **L — unverified** | No production metrics. Code shows unpaginated/capped queries and in-JS aggregation; public pages render acceptably locally |
| 20 | Scalability | **35** | 1 | M | Hard caps that silently truncate dashboards, `listUsers()` without pagination, ~220 unindexed FKs, cron windows without locks |
| 21 | Automation | **40** | 1 | M | Workflow engine and 6 crons are real; lifecycle reminders absent; two jobs unscheduled; digest never sends |
| 22 | Revenue optimization | **30** | **10** | M | 14 revenue streams, but Lead Generator renewal never bills, Featured returns 503, smart-cooler payments never recorded, no on-site confirmation or cross-sell, fee policy inconsistent (12) |
| 23 | Analytics | **10** | 3 | H | No analytics consumer; events only on a dead page; no UTM/referrer capture; no funnel can be measured |
| 24 | Reliability | **35** | 2 | M | Builds and tests pass; no error tracking or alerts; fire-and-forget emails; a documented real data-loss incident from hard deletes |
| 25 | **Overall product readiness** | **30** | — | M | The result of the above: a capable feature set that is not yet safe, segmented or measurable enough to scale |

### Weighted overall score: **29 / 100** (Critical deficiencies)

**Weighting method.**
- The five areas you asked to emphasize carry **weight 10 each**: registration, segmentation, onboarding, access control, revenue. Together they are about **49% of the total**.
- Data isolation and public website carry 5.
- Lead generation and role-specific functionality carry 4.
- Experience, marketplace, architecture and analytics categories carry 2–3.
- Performance, scalability and automation carry 1, because they are lower risk at the current (inferred) scale and partly unverified.
- Overall readiness is the outcome, so it is not weighted.

**Sensitivity.** An unweighted mean of categories 1–24 is ≈33. Even if the unverified performance score were 80, the weighted result would move by less than 1 point.

**What would move the score fastest:**

| Work | Score moves to |
|---|---|
| Phase 0 (days) | Access control ~55, data isolation ~50 (overall ~37) |
| Phases 1–2 | Registration, public site and analytics into the 60s (overall ~50) |
| Phases 3–5 | Segmentation and onboarding to 70–80 (overall ~65–70) |

## 3. Account types (summary of 03)

**12 database role values + 1 UI-only value**, experienced as roughly **11 account types**:

| # | Account type | How it exists today |
|---|---|---|
| 1 | Operator (new and established, indistinguishable) | `role=operator` |
| 2 | Location manager / business | `role=location_manager`; also "requestor" in code |
| 3 | Locator, marketplace | `role=locator` + `locator_status` |
| 4 | Locator, placement partner | `role=placement_partner` + `marketplace_team` membership |
| 5 | Locator, "Location Services" contractor | Separate tables and onboarding |
| 6 | Coffee customer | Usually `role=operator` + coffee flags |
| 7 | Storefront owner | Operator + storefront tenant |
| 8 | Storefront customer | `role=customer` + `storefront_tenant_id` |
| 9 | Supplier / manufacturer | `role=manufacturer_partner`, no nav |
| 10 | Staff | admin, sales, sales_manager, market_leader, director_of_sales + a hard-coded admin email list |
| 11 | Employee | Offered on signup, broken |

Plus guests who buy without accounts. **Missing types:** business customer wanting vending, financing applicant, lender, operator team member.

## 4. Proposed account architecture (summary of 03 §9, 04, 06)

```
Person (profile: identity only)
 ├─ memberships → Organization (kind: operator | locator_company | business | supplier | lender | internal)
 │                 ├─ org role: owner | admin | member (+ spend limit)
 │                 ├─ program enrollments: coffee, storefront, locator, supplier, featured… (status + reason)
 │                 ├─ entitlements: lead_generator, location_services, … (from payments)
 │                 └─ relationships: operator ↔ storefront customer, operator ↔ locator
 └─ staff roles (internal only): admin, sales, sales_manager, market_leader, director, finance, ops, support

Authorization: getActor() → can(actor, action, resource), RLS deny-by-default as backstop
```

**Workspaces:**
- **Operator** (new/established modes)
- **Locator**
- **Business** (coffee + vending requests)
- **Supplier**
- **Staff console** (departments)
- **Lender** later

One login, a workspace switcher showing only what the person belongs to, and "Add a workspace" as the single global cross-sell.

## 5. Top 10 issues

| # | ID | Issue | Sev |
|---|---|---|---|
| 1 | SEC-01 | Public signup API accepts `role: "admin"` | Critical |
| 2 | SEC-02 | `profiles` policy `FOR ALL USING (true)` applies to every visitor (live check needed) | Critical |
| 3 | SEC-03 | Operators' bank routing/account numbers returned by a public API | Critical |
| 4 | SEC-04 | QuickBooks OAuth callback unauthenticated with no state check; can swap the company | Critical |
| 5 | SEC-06 / SEC-05 / SEC-12 | 41 tables without RLS; client-header identity; sales reps can act on any order by ID | Critical/High |
| 6 | REG-01 / REG-02 | Placeholder homepage; most marketing behind a login wall | High |
| 7 | REG-03 / REG-05 | 12-field signup + global address gate; intent lost through verify/OAuth | High |
| 8 | ACC-01 / NAV-01 | No organizations or workspaces; same nav and ad-filled dashboard for every role | High |
| 9 | ANA-01 | No analytics at all; no attribution | High |
| 10 | REV-01 / REV-02 / TXN-02 | Lead Generator never renews; Featured checkout broken; smart-cooler payments never recorded | High |

The full register of 70+ items is in 17.

## 6. Implementation sequence (detail in 14)

| Phase | What | Effort |
|---|---|---|
| **0** | Emergency security fixes, no UX change | 3–5 days |
| **1** | Foundations (rebuildable schema, DB types, RLS backstop, error tracking, e2e harness, analytics) + ~20 quick wins | 3–4 wk |
| **2** | Public site + registration (homepage with intent picker, public teasers, 5-field signup, intent preserved, SEO) | 3–4 wk |
| **3** | Account architecture (orgs, memberships, enrollments, entitlements, staff roles, `getActor`/`can`, shadow mode) | 4–6 wk, can run alongside Phase 2 |
| **4** | Workspace shells, homes, staff console, design tokens | 4–6 wk |
| **5** | Workspace onboarding, enrollment engine, lifecycle reminders | 3–4 wk |
| **6** | Catalog/checkout/agreement consolidation, standing coffee orders, cross-sell | 6–8 wk |
| **7** | Funnels/CAC/LTV, recommendations, seats, payout consolidation, payroll removal | 4–6 wk |
| **8** | Testing, migration and rollout | Continuous |

**Total:** roughly 27–38 engineer-weeks. **A ready-to-use Claude Code prompt for each phase is in 14.**

## 7. Decisions needed (detail in 16)

Urgent:
- **D1:** legal advice on the bank-detail exposure.
- **D2:** public access model. Recommended: public marketing + teasers, gate details and actions.
- **D4:** reduce five location models to two.
- **D14:** confirm 5 workspaces + Staff.

Also needed:

| ID | Decision | Recommendation |
|---|---|---|
| D3 | Equipment fee policy | — |
| D5 | Locator verification timing | — |
| D6 | Lead Generator | Free metered lead magnet |
| D7 | Featured listings | Drop |
| D8 | Assistant | Go/no-go |
| D9 | Payroll | Move out |
| D10 | Analytics provider | Own events + PostHog |
| D11 | Spend limits | — |
| D12 | Dual control | — |
| D13 | One brand | — |
| D16 | Coffee application | Remove |
| D17 | Yahoo login | Drop |
| D18 | Storefront access | Request access |
| D19 | Locator profile consent | — |
| D20 | Coffee price visibility | — |

**Owner actions now, outside the code:**
- Revoke the Yelp API key committed in `legacy/`.
- Run the read-only SQL in 09 §8 to see whether the `profiles` policy is live.

---

## 8. Final executive review: 20 questions

**1. What have we actually built?**
A vending-industry operating system in embryo. It already combines:
- equipment sales (smart coolers, brand machines, supplier listings);
- three location-acquisition businesses (pay-per-lead marketplace, placement contracts with locators, done-for-you Location Services);
- a wholesale coffee program with white-label ordering pages operators give to their own customers;
- financing intake (SBA + Hearth);
- a full internal sales CRM with commissions, hiring and payroll;
- an order-fulfilment workflow engine;
- payouts.

It is several companies' worth of software sharing one login, one role column and one navigation bar.

**2. What is working well?**
- QuickBooks invoicing as the single customer payment rail.
- The workflow engine.
- Coffee ordering and tracking.
- The public machine-listing shape (the right pattern, used once).
- The assistant module's tests and isolation.
- A clean TypeScript/ESLint/build pipeline with 1,011 passing tests.
- Honest copy on the Location Services page ("locations are not guaranteed").
- A high-quality smart-cooler hero.
- Good page-level gating in the proxy.

The team ships real features quickly.

**3. What is broken?**
- **Security:**
  - admin self-signup;
  - public bank details;
  - QuickBooks takeover;
  - header-based identity;
  - an open redirect;
  - a committed API key.
- **Product:**
  - the placeholder homepage;
  - the Employee signup option;
  - welcome email and CRM lead for email signups;
  - emailed agreement and proposal links that demand a login;
  - Featured checkout (503);
  - Lead Generator renewals and expiry;
  - smart-cooler payment recording;
  - locator status after a profile edit;
  - financing for existing emails (409);
  - signup beyond ~50 users (unpaginated user listing, which will fail as the user count grows).

**4. What is incomplete?**
- Organizations and workspaces.
- Supplier experience (no nav, no emails).
- Storefront self-enrollment.
- Lifecycle reminders.
- Standing coffee orders.
- Analytics.
- Monitoring.
- A rebuildable schema and DB types.
- An e2e suite.
- Dual control on money movement.
- Three flag-off modules: the assistant, business plans and commerce quotes.

**5. What are we unnecessarily overcomplicating?**
- Five location-acquisition models.
- Four ways to buy a machine.
- Nine checkout endpoints.
- More than seven agreement stores.
- Five payout rails.
- Three commission ledgers.
- 42 email clients.
- Seven-plus authorization helpers plus ~142 inline role checks.
- Three palettes in one coffee purchase.
- Four names for the locator.
- A 5,024-line admin page.
- A coffee application that auto-approves.

**6. What should we eliminate?**
- The placeholder homepage and stats.
- The floating financing button.
- The dashboard carousel and marketing scroll.
- The "Employee" and "Sales Rep" signup fields.
- The global address gate.
- Featured listings (for now).
- Routes-for-sale as a separate system.
- Pipelines + PayPal + PandaDoc (after migrating open items).
- Yahoo login.
- The legacy signup route.
- The hard-coded admin email list.
- `legacy/`.
- The coffee application step.
- Payroll inside the platform.
- The "Legacy Mode" label.
- Stripe leftovers.
- The assistant/business-plan code, if D8 is no.

**7. What should we protect behind registration?**
Gate **acting and contact details**, not discovery.

**Registered users get:**
- seller contact details and exact addresses;
- full location-lead details;
- messaging;
- tier pricing;
- the Lead Generator tool;
- financing results.

**Approved or paying users only get:**
- purchased leads;
- order history and invoices;
- payouts;
- locator submissions;
- storefront management.

**Public teasers:**
- location requests (city, category, machine type);
- operator profiles (business name, service area, machine types);
- equipment catalog with prices;
- coffee catalog with list prices;
- How it works;
- Pricing;
- financing calculator.

**Never public:** bank details, other users' requests, contracts, internal notes.

**8. Are we leading strongly enough with account creation?**
**No.** The homepage has six competing CTAs and none is "create an account". The login wall appears before any value, with no explanation of what's behind it. Signup asks 12 questions. The visitor's intent is discarded. Login is the visitor's most common experience; signup should be.

**9. How many distinct account types currently exist?**
12 role values in the database + 1 UI-only, experienced as **about 11 account types**, plus guest buyers. The true count of distinct behaviours is higher because coffee, storefront, locator and supplier status live in side columns.

**10. How many distinct experiences should exist?**
**Six:**
1. Operator (with new/established modes)
2. Locator
3. Business (coffee + vending)
4. Supplier
5. Staff console with departments
6. Lender, later

Plus one public website.

**11. Which account types are poorly served?**
In order:
- **Suppliers**: no navigation, no emails, rejection reasons invisible.
- **Businesses wanting vending**: no public path, no signup option.
- **Locators**: three systems, two onboardings, status bugs.
- **Coffee customers**: typed as operators, shown operator UI.
- **Storefront customers**: invite-only, re-verify, blocked menu links.
- **Staff**: no overview, no queue, ungrouped tools.

**12. Are our users seeing functionality they do not need?**
**Yes, almost all of it.**
- Every signed-in user sees placements, locations, coffee, websites and machines.
- Admins and coffee customers see "Request Location Services" as their primary action.
- Storefront customers see menu items they can't open.

**13. Is our architecture capable of supporting the proposed account segmentation?**
**Yes, with a staged migration, not a rewrite.**
- Next.js route groups, server layouts and Supabase support workspaces, memberships and RLS natively.
- What's missing is the data model (organizations/memberships/enrollments), one authorization layer, and generated types.
- Phase 1 foundations make Phase 3 safe; shadow mode makes the authorization switch reversible.

**14. Where are we losing potential revenue?**
- Lead Generator renewals never billed and access never expiring.
- Featured checkout broken.
- Smart-cooler payments not recorded, so fulfilment isn't triggered reliably.
- Request-location intakes no longer reaching paying placement partners.
- Every checkout ending on a QuickBooks page with no confirmation or next offer.
- No standing coffee orders or reorder reminders.
- Guest buyers never becoming accounts.
- Most marketing and listings invisible to search engines.
- No attribution to know which channel pays.
- Inconsistent fees on equipment.
- Seller contacts leaking from public APIs, which undercuts paid leads.

**15. What are the five biggest improvements we could make?**
1. Close the P0 security holes (days).
2. A public homepage with "What brings you here?" plus public teasers and a 5-field signup that preserves intent.
3. Organizations and workspaces with one authorization layer.
4. Per-workspace homes with a next-step card, replacing the shared ad dashboard.
5. Instrumented funnels + an on-site confirmation page with one contextual cross-sell, plus standing coffee orders.

**16. What are the five biggest risks?**
1. A breach through self-serve admin or the `profiles` policy, exposing customer financial data and the business's books.
2. Legal exposure from bank details already served publicly (D1).
3. Silent failures (no monitoring) in money paths: payouts, invoices, webhooks.
4. An unreproducible schema, so a bad migration or region failure can't be rebuilt.
5. Regressions while reshaping authorization without types, e2e tests or a shadow mode, which is why Phase 1 precedes Phase 3.

**17. What would you fix first if this were your company?**
- Today: revoke the Yelp key, run the `pg_policies` query, and call a lawyer about the bank details.
- This week: ship Phase 0.
- Next month: Phase 1 (error tracking and analytics first, so every later change is measured), then the new homepage and signup.

**18. What would you change if you owned 100% of the business and funded every engineering hour?**
- Stop adding features for a quarter. Spend it on Phases 0–4: security, foundations, front door, organizations, workspaces.
- Cut the business to the three things that compound: the location marketplace (supply from locators, demand from operators), equipment, and coffee as recurring revenue.
- Move everything else out of the platform: payroll, Pipelines, PayPal, PandaDoc, Featured, routes-for-sale, and the assistant unless it serves the new-operator plan.
- Hire or contract one senior engineer focused only on data model and authorization.
- Put one person on onboarding metrics weekly.

**19. Would this product meet an exceptionally demanding standard of simplicity, design and engineering?**
**No, not today.**
- **Simplicity:** fails (one product for everyone, duplicate flows).
- **Design:** good parts, an incoherent whole.
- **Engineering:** capable code without guardrails (no auth layer, no types, no monitoring, critical holes).

The gap is fixable, and the plan above closes most of it in two to three quarters.

**20. Is Vending Connector genuinely ready to become the leading marketplace in the vending industry?**
**Not yet. It has the breadth to get there; it lacks the foundations to scale safely.** No competitor-level claim can be verified from code alone, but a platform combining locations, equipment, coffee and financing for operators is a strong position.
- **What stands between today and leadership:** trustworthy security, a front door that converts, workspaces that make each customer feel the product was built for them, and measurement.
- **What it does not need:** more features.

---

**Documents:**
- 01 Platform inventory
- 02 Public access & registration
- 03 Account types
- 04 Roles & permissions
- 05 Current journeys
- 06 Recommended journeys
- 07 Dashboards & navigation
- 08 Onboarding
- 09 Access control
- 10 Simplicity review
- 11 First principles
- 12 Revenue & conversion
- 13 Technical health
- 14 Roadmap + Claude Code prompts
- 15 Testing
- 16 Decisions
- 17 Issue register

---

# 01 — Platform Inventory

**Scale (VERIFIED):** 192 pages · 485 API routes · ~159 lib modules · ~189 tables across 211 migrations · ~203k lines of TypeScript · 107 test files.

**Labels and status values.**
- **Status:** Functional* (code path complete, not exercised end to end) · Unverified · Partial · Broken · Redundant · Unused · Unnecessarily complex · Missing.
- No feature is rated "fully functional and verified". No data-backed workflow could be exercised without a real Supabase project and synthetic accounts, and none were available.
- **Staleness:** the git clone is shallow, starting 2026-09-09. "Stale" means no commits since that date.

## 1. Feature inventory

| Feature | Audience | Key code | Status | Key deficiency | Disposition |
|---|---|---|---|---|---|
| Multi-audience homepage | Visitors | `src/app/HomePageClient.tsx` | **Unused**: never renders (`src/proxy.ts:359-371`) | Holds every analytics call on the site | Replace with a new "What brings you here?" homepage |
| Smart-cooler store + guest checkout | Equipment buyers | `src/app/smart-coolers/*`, `src/app/api/smart-coolers/machines/[id]/checkout` | Partial | The de facto homepage with placeholder copy. Purchases stay "invoiced" forever: no QuickBooks webhook handler | **Keep as the one equipment checkout**; fix payment confirmation |
| AI vending brands | Equipment buyers | `src/app/brands/[slug]` | Functional* | Routes to a *different* checkout than the smart-cooler cards | Merge into one catalog |
| Machine listings (buy-now, manufacturer fulfilment) | Buyers, manufacturers | `machines-for-sale/*`, `post-machine`, `lib/machineListings`, `lib/manufacturerPayouts.ts` | Unverified | Second catalog; adds 5% + 2.9% fees the smart-cooler path doesn't | Merge into one catalog |
| Routes for sale | Operators | `routes-for-sale`, `post-route`, `api/routes` | Stale | Duplicates `user_listings` type "route"; list API leaks seller contacts | Merge into one listings system |
| P2P marketplace (leads, locations, routes) | Operators, locators | `marketplace`, `my-listings`, `api/user-listings` | Stale | 15% fee, manual seller payout; overlaps two other systems | Merge |
| Pay-per-lead location requests | Operators | `browse-requests` (1,182 lines), `requests/[id]`, `post-request`, `api/requests`, `api/checkout` | Stale | Paid fields given away by the public API | Keep; fold into "Locations" |
| Request Location (VC finds a location) | Operators | `request-location`, `api/request-location` | Partial | Deposit removed in #814, so the placement-marketplace bridge never fires (`lib/marketplace/contracts.ts:34` only called from `lib/workflows/paymentSync.ts:412`; INFERRED). Success page bounces anonymous users to login | Rewire to publish on intake |
| Location Services (hire a locator weekly) | Operators, businesses | `locators/*`, `lib/locationServices*.ts`, cron sweep | Functional* | **The only working recurring revenue.** Locators are admin rows not linked to user accounts; billing is outside the financial ledger | Keep; unify locator identity |
| Placement-provider marketplace | Locators, operators | `placement/*` (14 pages), `operator/marketplace`, `api/marketplace/*` | Stale · Unnecessarily complex | Feed starved after the deposit removal; two payout rails | Decide between this and Location Services (16-D4) |
| Location / lead intake | Businesses, sales | `location-intake`, `lead-intake`, `api/intake*` | Stale · Redundant | Location-request entry points #6 and #7 | Merge into one intake |
| Location agreement / NCA e-sign | Location owners | `location-agreement/[token]`, `non-circumvention/[token]` | **Broken for external signers**: gated by an allowlist mistake | Separate token-sign engines | Fix the allowlist now; merge engines later |
| Operator directory + Featured ($29.99/mo) | Businesses, operators | `browse-operators`, `operators/[id]`, `become-featured`, `api/featured-subscription` | **Broken**: checkout returns 503 since Stripe was removed | Public API leaks bank details | Remove the Featured CTA now; fix the API |
| Coffee program | Coffee tenants, operators | `src/app/coffee` (21 pages), `api/coffee` (25), `lib/coffee*.ts` | Functional* (active development) | "Application" auto-approves; no standing orders; agreement not enforced by default | **Core.** Add standing orders and drop the fake application |
| White-label coffee storefronts | Operators + their customers | `coffee/storefront/*`, `coffee/o/[slug]`, `lib/storefront/*` | Functional* | Invite-only (no self-enrolment); one owner, no staff; customers bound to one storefront | Keep behind a flag until adoption is proven |
| Inventory / purchasing / replenishment | Admin | `api/admin/inventory` (24), `lib/inventory/*` | Stale | Digest cron never scheduled; forecasting premature | Pause/simplify |
| Financing | Equipment buyers | `financing/*`, `api/financing`, `FinancingFab.tsx` | Partial | Lead capture + Hearth iframe (partner slug names another company); no lender integration or revenue capture; existing users get a 409 that discards their answers | Keep as lead capture; instrument; fix the 409 |
| Lead Generator ($9.99/mo) | Operators | `tools/lead-generator/*`, `lib/leadGenerator*.ts` | **Broken billing**: renewal never runs, access never expires; unmetered Google Places cost | Fix or turn into a free, metered lead magnet (16-D6) |
| Sales CRM | Internal | `src/app/sales` (37 pages), `api/sales` (66) | Unverified · Unnecessarily complex | Duplicate account rows break close-rate math; two commission systems; per-record authorization gaps | Simplify |
| Pipelines (PandaDoc + PayPal) | Internal | `sales/pipelines/*`, `api/pipeline-items` | Stale · **Redundant** with deals → orders | The only user of PayPal and PandaDoc; webhooks fail open | Remove after migrating any open items |
| Workflows (fulfilment) | Internal ops | `sales/workflows`, `account/workflows`, `lib/workflows/*` | Unverified | Due-soon cron not scheduled; 1,296-line service untested | Keep; schedule; test |
| Contractor / manufacturer onboarding, team credentials | Internal, suppliers | `onboarding/[token]`, `manufacturer/*`, `lib/teamCredentials` | Stale | Credentials emailed in plaintext; manufacturer has no nav, no dashboard, no status emails | Keep minimal; magic-link invites |
| Payroll, time clock, careers, hiring | Internal HR | `payroll/*`, `sales/time-clock`, `careers`, `sales/candidates` | Stale | A full HR/payroll system inside a marketplace raises the stakes of every breach | **Remove**; use an off-the-shelf HR/payroll provider (16-D9) |
| Website builder / services | Operators | `website-services`, `website-builder/*` | Stale | No price or checkout; marketing page gated | Keep as lead capture; ungate the marketing page |
| AI assistant "Vinnie" + business plans + commerce quotes | Prospects, operators | `assistant`, `lib/assistant`, `lib/businessPlan`, `lib/commerce` | Implemented, **flag-off** | ~100 files for a feature that is off; 4th equipment checkout | Go/no-go decision (16-D8) |
| Agreements / e-sign | All | `agreements/[token]`, `sign/[token]`, `lib/agreements/*`, `generate*Pdf.ts` | Unverified · **Redundant** (more than 7 stores + PandaDoc) | | One agreement engine |
| Notifications | All | 42 `new Resend(` sites; `lib/marketplaceSms.ts`; digest | Functional* | No templates, three brand names, ~80 hard-coded staff addresses, no bounce webhook | One notification service |
| Analytics | — | `src/lib/analytics.ts` | **Missing in effect**: pushes to a `dataLayer` nothing reads, from a page that never renders | | Build (see 12) |

**Unused DB tables (VERIFIED, no `.from()` references):** `financing_requests`, `machine_orders`, `machines`, `payment_allocations`, generic `subscriptions`, `sales_lead_activities`, `sales_account_merges`, `email_templates_v` v1.

**Unused lib modules (VERIFIED, no importers):** `permissions.ts` (including its `filterByRole` helper; sales list routes implement scoping inline instead, e.g. `src/app/api/sales/leads/route.ts:16-26`), `pipelineTypes.ts`, `supabaseMiddleware.ts`, `locations/access.ts`.

## 2. Page and route inventory

The full per-route table (192 rows: purpose, access, in-page gate, audience, status) was generated from `src/proxy.ts`'s own allowlist logic. **31 pages are public and 161 require login.** Grouped:

| Group | Routes | Access | Notes |
|---|---|---|---|
| Public marketing / commerce | `/` → `/smart-coolers`, `/brands/[slug]`, `/locators`, `/locators/[id]/checkout`, `/financing`, `/financing/complete-application`, `/request-location`, `/careers`, `/assistant` (flag), legal | Public | `/` serves smart-coolers; canonical tag wrong on all |
| **Marketing pages wrongly gated** | `/how-it-works`, `/pricing`, `/website-services`, `/coffee`, `/placement`, `/browse-operators`, `/browse-requests`, `/routes-for-sale`, `/machines-for-sale` | Login | 5 of these are in the sitemap |
| Auth | `/login`, `/signup`, `/check-email`, `/verify-email`, `/verify-email-required`, `/resend-verification`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/complete-profile` | Public (complete-profile gated) | Open redirect on login |
| Token portals (working) | `/onboarding/[token]`, `/sign/[token]`, `/payroll/[token]`, `/coffee/claim/[token]`, `/coffee/invite/[token]`, `/coffee/quote/[token]`, `/coffee/o/[slug]`, `/coffee/guest-checkout`, `/placement/onboarding` | Public | Need `noindex` |
| **Token portals (broken)** | `/non-circumvention/[token]`, `/location-agreement/[token]`, `/agreements/[token]`, `/coffee/proposals/[token]`, `/coffee/track/[token]` | **Login (bug)** | External recipients hit a login wall |
| Universal customer area | `/dashboard`, `/dashboard/profile`, `/account/*`, `/your-leads`, `/saved-requests`, `/my-listings`, `/my/commissions`, `/post-request`, `/post-route`, `/post-machine`, `/listings/new` (dead stub), `/website-builder/*`, `/become-featured` (broken), `/tools/lead-generator/*` | Login | One dashboard for every role |
| Coffee (signed-in) | `/coffee/agreement`, `/apply`, `/checkout`, `/orders`, `/orders/[id]`, `/pricing-calculator`, `/coffee/storefront/*` | Login | |
| Operator marketplace | `/operator/contracts/*`, `/operator/marketplace/*` | Login | The 4th "marketplace" |
| Placement-provider workspace | `/placement/*` (14) | Login | The closest thing to a real workspace |
| Manufacturer | `/manufacturer/apply` (2,592 lines), `/manufacturer/orders` | Login | No nav entry |
| Sales CRM | `/sales/*` (37) | Login + client-side role guard (`src/app/sales/layout.tsx:65-107`) | |
| Admin | `/admin/*` (~45) | Login, **no layout guard** (`src/app/admin/layout.tsx`) | Data protected only by APIs |

**Redundant entry points:**
- **Nine location/marketplace entry points:** `/request-location`, `/post-request`, `/location-intake`, `/placement/submissions/new`, `/browse-requests`, `/marketplace`, `/routes-for-sale`, `/operator/marketplace`, `/locators`.
- **"Machines for Sale" reaches five places:** `/smart-coolers`, `/machines-for-sale`, `/brands/*`, `/post-machine`, `/machines-for-sale/[id]`.
- **Two lead-generator shells:** `/tools/…` and `/sales/…`.
- **Two homepages.**

## 3. Navigation inventory (VERIFIED, `src/app/components/Navbar.tsx`)

| Element | Items | Audience filtering |
|---|---|---|
| Top nav: Marketplace | Available Locations, Sell a Location, Machines for Sale | None |
| Top nav: Services | Financing, Coffee Program, Website Services, Location Services | None |
| Top nav: Community | Placement Providers, Operators | None |
| Drawer | How It Works | None |
| Buttons (anonymous) | Login, Get Started (outline), **Request Location Services** (filled) | — |
| Mode switch | "Legacy Mode / AI Mode" | Shown to everyone, including anonymous visitors |
| User menu | Dashboard, Your Leads, Saved Requests, My Agreements, Profile, Placement Providers, Get Your Own Vending Website, Coffee (flag), CRM (sales roles except `sales_manager`), Admin Panel | Three conditional items only |
| Storefront customer | Trimmed top nav; **user menu still shows irrelevant links that dead-end** | Partial |
| Manufacturer | — | **No entry at all** |

## 4. Integrations

| Provider | Purpose | Status / risk |
|---|---|---|
| Supabase | DB, auth, storage | Service role used in 421 routes |
| QuickBooks Online | **Every** customer payment (invoice + hosted pay page); bills for payouts | Single rail. No card-on-file, so recurring billing is weak. **OAuth callback has no state check (P0-4)** |
| PayPal | Pipeline payments only | Redundant; webhook fails open without its secret |
| Dwolla + Plaid | ACH payouts to placement partners and manufacturers | Webhook HMAC correct. Sandbox by default |
| PandaDoc | Pipeline e-sign only | Redundant; wrong verification algorithm; fails open |
| Resend | All email | 42 separate clients; no bounce/complaint webhook |
| Twilio | Marketplace SMS | No opt-out handling seen (INFERRED) |
| OpenAI | Assistant | Flag-off |
| Google | Places (lead generator), Maps, Sheets/Drive (one refresh token, INFERRED personal), OAuth | Places usage unmetered |
| Yahoo | Social login | Extra auth surface; unsigned state |
| Hearth | Financing widget | Hard-coded IDs; partner slug names another company |
| Calendly | Consult booking | Untracked |
| Stripe | Removed 2026-10-12 | Left Featured broken; residual columns |

## 5. Account types, forms, CTAs, onboarding

- Account types and roles: see **03**.
- Forms (27 user-facing forms with field counts): see **05 §4**.
- CTAs: see **02 §6**.
- Onboarding workflows: see **05**.

---

# 02 — Public Access and Registration Strategy

**Method.**
- Every page path was classified by running `src/proxy.ts`'s own `isPublicPath` logic (lines 28-88) in a scratch script.
- Every public `GET` API handler was read.
- The signup, OAuth, verification and redirect code was traced.
- Public pages were rendered locally with placeholder backend credentials (see 10 for the screenshots). Data-backed sections could not load.

Labels: VERIFIED means confirmed in code or rendered. INFERRED means reasoned.

## 1. The headline: the access model is upside down

| Layer | What's gated | Effect |
|---|---|---|
| **Pages** | **161 of 192** require login (31 public) | Marketing pages are hidden from humans and search engines |
| **APIs** | Effectively none at the proxy (`src/proxy.ts:204-217`); each route self-guards, and several public `GET`s return valuable data | Scrapers get the data that visitors are told to register for |

> Today the platform hides its **advertising** behind a login wall while giving away its **inventory** through public JSON. The fix is to reverse both: open the marketing and teaser surfaces, and lock the data.

## 2. What an anonymous visitor can do today (VERIFIED)

| Capability | Today |
|---|---|
| **See** | `/` (which is really `/smart-coolers`, see §4), `/brands/[slug]`, `/locators` (named locators, headshots, hourly rates), `/financing`, `/request-location`, `/careers`, legal pages, operator storefronts `/coffee/o/[slug]`, token portals |
| **Browse** | Smart-cooler and brand catalog with prices. **Nothing else**: locations, routes, operators, marketplace, coffee catalog, how-it-works and pricing all redirect to `/login` |
| **Download** | Smart-cooler spec sheets; PDFs via token portals |
| **Submit** | Request-location (creates a sales lead, **no account**), financing pre-qual (creates a provisional account; good), careers, placement-provider onboarding, AI assistant (flag-gated) |
| **Purchase** | Smart-cooler machines (QuickBooks invoice, **no account created**), locator hourly subscription (**no account**), coffee guest checkout (provisional account) |
| **Retrieve through APIs** | See §3. Far more than the pages show |

## 3. Public API exposure (VERIFIED)

| API | Returns to anonymous callers | Severity |
|---|---|---|
| `GET /api/operators/[id]` | Whole `profiles` row minus two Stripe IDs, **including bank routing and account numbers** (`src/app/api/operators/[id]/route.ts:11-40`) | **Critical (P0-3)** |
| `GET /api/operators?mode=profiles` | Enumerable operator list (uncapped `limit`); featured operators' full profile incl. payout fields (`src/app/api/operators/route.ts:16-86`) | **Critical** |
| `GET /api/requests` | Description, price, daily traffic, commission notes, poster name/company: **the exact fields `/pricing` sells**. Anonymous callers get *more* than signed-in operators. `mine=true&user_id=<any>` returns another user's private requests | High |
| `GET /api/routes` | `route_listings.*` incl. seller `contact_email`, `contact_phone`, asking price, revenue (the detail endpoint strips these; the list does not) | High |
| `GET /api/user-listings` | Asking prices (contacts stripped) while the page is gated | Medium |
| `GET /api/coffee/products` etc. | Full coffee catalog incl. tier prices, SKU, QuickBooks item IDs while `/coffee` is gated | Medium |
| `GET /api/machine-listings[/id]` | Allowlisted public shape (`publicShape.ts`) | **Done right**: the pattern to copy |

## 4. Homepage reality (VERIFIED, also rendered)

- `src/proxy.ts:371` **rewrites signed-out `/` to `/smart-coolers`**. `src/proxy.ts:359-368` redirects signed-in `/` to `/dashboard`.
- The 548-line multi-audience homepage (`src/app/HomePageClient.tsx`) and all 12 of the platform's analytics calls inside it **never render**.
- The page every visitor actually sees is a smart-cooler store whose source says `PLACEHOLDER CONTENT — replace before launch` (`src/app/smart-coolers/page.tsx:33`). It shows unsupported stats ("1,500+ units in the field", "99% recognition accuracy").
- The site's metadata says "Vending Machine Marketplace — connect locations with operators", but the page says "smart cooler store".
- No locator, coffee, financing, supplier or business-customer path appears above the fold.

## 5. Registration funnel today (VERIFIED trace)

```mermaid
flowchart TD
  V[Visitor clicks nav item<br/>e.g. Available Locations] --> L[/login?redirect=path<br/>query string dropped/]
  L -->|"Create one" link<br/>drops redirect| S[/signup<br/>12 fields, 10 required<br/>incl. full mailing address + phone/]
  S --> API[POST /api/auth/signup-email<br/>writes client role unvalidated]
  API --> CE[/check-email/]
  CE --> VE[/verify-email<br/>does NOT sign in/]
  VE -->|Log in link, no redirect| L2[/login again/]
  L2 --> G{proxy gates}
  G -->|contact missing| CP[/complete-profile<br/>search cleared → /dashboard/]
  G -->|unverified| VR[/verify-email-required<br/>search cleared/]
  G --> D[/dashboard — generic, same for all roles/]
```

- **Intent is preserved only** for OAuth with a stored redirect, or for an already-verified, complete account logging in.
- It is **lost** for every new email signup, every pass through complete-profile or verify-required, every `?next=` link (`/coffee/storefront`, `/manufacturer/*` use `next`, but login and signup read only `redirect`), and every query string.
- **Broken role option:** "Employee" fails on email signup (DB constraint) and silently becomes `operator` on OAuth.
- **Missing choices:** coffee customer, supplier, business wanting vending. "Location Manager" is internal jargon for the last.
- **Open redirect:** `LoginClient.tsx:155-156, 262-263` assigns `?redirect=` straight to `window.location.href`. The OAuth callback does the same from localStorage (`CallbackClient.tsx:329-330`). This allows phishing redirects and `javascript:` URLs. **P1 security.**
- **Unverified-signup endpoint:** legacy `POST /api/auth/signup` creates `email_confirm: true` accounts for any address (`src/app/api/auth/signup/route.ts:18-24`). No UI calls it. Delete it.
- **Welcome email and CRM lead are never created for email signups.** The page calls `/api/auth/signup-lead` without auth or `business_name`, so the route always returns 401 or 400 (`SignupClient.tsx:262`; `signup-lead/route.ts:16,42`).

## 6. Calls to action (VERIFIED)

| Surface | Primary CTA | Problem |
|---|---|---|
| Anonymous navbar | **"Request Location Services"** (filled) | The dominant CTA is a paid service; "Get Started" (signup) is a secondary outline button |
| Navbar dropdowns | 9 items | 7 of 9 lead to a login wall. "Sell a Location" opens a browse page. "Machines for Sale" resolves to three different URLs |
| Live homepage (`/smart-coolers`) | "Shop All Machines" | One signup CTA, at the very bottom |
| Footer | Mostly gated links; `/listings/new` is a dead stub | Dead ends |
| `/request-location` success | Auto-redirects after 5 s to gated `/browse-requests` | Converted lead bounced to a login wall |
| `/financing` success | "Back to Dashboard" | Guest → login wall |
| Emailed token links | `/non-circumvention/[token]`, `/location-agreement/[token]`, `/coffee/proposals/[token]`, `/agreements/[token]`, `/coffee/track/[token]` | **Gated by allowlist mistakes**, so external recipients are asked to log in to an account they don't have (`src/proxy.ts:40,61-82`) |

## 7. SEO (VERIFIED)

1. The root layout sets `alternates.canonical: "/"` (`src/app/layout.tsx:42-44`). Every public page without an override inherits it: `/smart-coolers`, `/locators`, `/financing`, all `/brands/*`. **They all tell Google they are the homepage.**
2. Five of the eight sitemap URLs 307 to `/login` (`src/app/sitemap.ts:5-15`). The genuinely public pages are missing from it.
3. Titles are doubled ("… | Vending Connector | Vending Connector").
4. **No listing, location, operator or city page is indexable.** For a marketplace, that is its largest organic-traffic asset, forfeited.
5. Token pages are public with no `noindex`. There is no structured data.

## 8. Answers to the twelve questions

| # | Question | Answer |
|---|---|---|
| 1 | Giving away too much before registration? | **Through APIs, yes, badly** (bank data, seller contacts, paid lead fields, wholesale pricing). **Through pages, no**: we give away too *little*. |
| 2 | Is registration the primary conversion objective? | **No.** The dominant CTA is a paid locator service; the landing page is a machine store; signup is secondary. |
| 3 | Compelling reason to register? | **Not articulated anywhere a visitor can see it.** The value (locations, operators, coffee wholesale, financing) sits behind the wall with no preview. |
| 4 | CTAs clear and consistent? | **No.** A different primary CTA on every surface; three URLs for one product; label/destination mismatches. |
| 5 | Can visitors bypass the journey? | **Yes**: for data via public APIs; for purchases via three guest checkouts, two of which create no account. Normal navigation, on the other hand, dead-ends at `/login`, not `/signup`. |
| 6 | Leads collected at the right stage? | Partly. `/financing` does it right (lead + provisional account). `/request-location`, smart-cooler and locator purchases capture money or a lead but **no account**. No spam protection anywhere. |
| 7 | Unnecessary friction? | **Yes.** Ten required fields at step 1, including full mailing address; a hard address gate before any page; verify-then-log-in-again. |
| 8 | Offer marketplace previews? | **Yes.** Teaser cards (city, category, traffic band, blurred specifics) on public, indexable pages, with "Create a free account to see details". |
| 9 | Which pages stay public and indexed? | See §9. |
| 10 | What to reserve for registered users? | Contact details, exact addresses, decision-maker info, wholesale pricing, full listing detail, purchasing, applications, dashboards, training, downloads. |
| 11 | Losing customers to registration? | **Very likely** (INFERRED; no analytics exist to measure it): login walls without context, heavy form, lost intent, broken employee path, dead-end success pages. |
| 12 | Preserving intent through registration? | **No**, except for OAuth with a stored redirect. |

## 9. Recommended access matrix

| Surface | Public & indexed | Public preview (teaser), indexed | Registered | Registered + approved / entitled |
|---|---|---|---|---|
| Homepage, company, how it works, pricing explainer, FAQ, testimonials, contact, legal | ✅ | | | |
| Machine / smart-cooler / brand pages with list prices | ✅ (Product schema) | | | |
| Coffee program marketing | ✅ | | Wholesale catalog & prices | Ordering (program enrollment) |
| Financing marketing | ✅ | | Application (keep guest-capable, auto-creates account) | |
| Location services / locator marketing | ✅ (no rates or headshots unless the locators consent) | | Hire flow | |
| Location marketplace | | ✅ city / category / traffic band / price band, no address or contacts | Full listing detail, save, request | Purchase (operator workspace) |
| Operator directory | | ✅ company name, city, categories | Contact / message | |
| Routes for sale | | ✅ city, machine count, revenue band | Seller contact, financials | Purchase |
| Operator location requests (demand) | | ✅ count by metro ("43 operators looking in Dallas") | Request details | Locator workspace: accept / submit |
| Training, downloadable resources | Summary / table of contents | | ✅ | |
| Dashboards, orders, messages, earnings, payouts | | | | ✅ |
| Token portals (sign, proposals, tracking) | Public, **noindex** | | | |

**Principle:** anything that helps a stranger decide we are worth their time is public. Anything that lets them **act on** or **contact** a counterparty requires an account. Anything involving money or someone else's data requires the right workspace and approval.

## 10. Recommended conversion funnels

**One shared pattern** for every gated action:

```mermaid
flowchart LR
  A[Public teaser page] -->|gated CTA e.g. 'See location details'| W[Value wall<br/>what you get + Continue with Google / email]
  W --> S1[Step 1: name, email, password or Google]
  S1 --> S2[Step 2: What brings you here? — pre-selected from the CTA]
  S2 --> V[Verify email<br/>link signs you in]
  V --> O[Only the onboarding fields this intent needs]
  O --> R[Return to the exact page + action<br/>e.g. /locations/123?intent=request]
```

Implementation requirements:
- Intent stored server-side, keyed to the signup (a signed `return_to` + `intent`), not in localStorage.
- One validated same-origin redirect helper used by login, signup, verification, complete-profile and OAuth.
- `next` and `redirect` unified.

| Journey | Public entry | Gate | Persona pre-select | Minimum onboarding before return | Lands on |
|---|---|---|---|---|---|
| View available locations | `/locations` teaser grid | "See details" | Operator | Metro + machine types (2 taps) | The listing clicked |
| Request a location | `/request-location` | Submit | Operator | Contact phone (needed for follow-up) | Request tracker in the operator workspace |
| Buy equipment | Product page | "Buy now" | Operator (new/existing question) | Shipping address at checkout, not signup | Checkout → on-site confirmation → "Need a location for it?" |
| Apply for financing | `/financing` | Submit (guest OK) | Operator | Fields of the application itself | Application status page |
| Become a locator | `/locators/join` | "Start earning" | Locator | Territory; W-9 and bank **deferred until first payout** | Operator Requests in the locator workspace |
| Coffee for my business | `/coffee` | "Get pricing" | Business (coffee) | Business name + location count | Wholesale catalog with "Place first order" |
| Vending for my workplace | `/get-vending` | "Request service" | Business | Address of the site | Request tracker |
| Supply equipment / products | `/suppliers` | "Apply" | Supplier | Company + category | Supplier application status |

---

# 03 — Account Type Inventory

**Method.** Source and migration review only. "VERIFIED" means confirmed in repository code or migration text. Anything about how the live database behaves is INFERRED, because production was not accessed. File references are `path:line`.

## 1. Headline

- There is **one `profiles.role` text column**, and it does five jobs at once:
  - customer persona (operator, locator)
  - employee job title (sales, market_leader)
  - platform super-user (admin)
  - storefront tenancy (customer)
  - partner-program enrollment (placement_partner, manufacturer_partner)
- Around it sit **at least nine parallel capability mechanisms**:
  - boolean flags
  - 1:1 partner tables
  - a locator team table
  - a storefront FK
  - sales-market memberships
  - an `employees` table with its own role vocabulary
  - workflow assignments
  - an entitlement table used for one key
  - a hard-coded admin email allowlist
- The latest constraint (`supabase/migrations/180_profiles_role_customer.sql:22-29`) allows **12 role values**. One more, `employee`, is offered in the UI and rejected by the database.
- **Ten** role values are actually reachable. Counting what users experience, including table-based programs and guest "provisional" accounts, there are **about 11 distinct account types**.
- There is **no platform-wide organization or workspace model**.

## 2. Role values (`profiles.role`)

| # | Role | How it's obtained | Approval | Lands on | Status |
|---|---|---|---|---|---|
| 1 | `operator` | Default signup chip (`src/app/signup/SignupClient.tsx:27-31`). Also the fallback for OAuth, guest-checkout provisional accounts (`src/lib/auth/provisionalAccount.ts:117,142`) and failed "employee" signups | Email verification + contact-on-file gate (`src/proxy.ts:402-481`). No business verification | `/dashboard` (`src/proxy.ts:359-368`) | Implemented. No new vs existing operator distinction |
| 2 | `locator` | Signup chip, or self-switch on `/dashboard/profile` (`src/app/dashboard/profile/page.tsx:263-275`) | Admin sets `locator_status`. Only gates listing creation (`src/app/api/user-listings/route.ts:88`) | `/dashboard` | Implemented. Overlaps `placement_partner` |
| 3 | `location_manager` | Signup chip; storefront-invite default | None | `/dashboard` | Implemented. Effectively "business wanting vending" |
| 4 | `requestor` | DB default; never offered in UI; admin calls it "Location" (`src/app/admin/page.tsx:434`) | None | `/dashboard` | Legacy duplicate of `location_manager` |
| 5 | `customer` | Storefront invite signup (`SignupClient.tsx:59-86`) | Invite token / email claim (`src/proxy.ts:135-192`) | `/coffee/o/{slug}` | Implemented. Bound to **one** storefront (`profiles.storefront_tenant_id`) |
| 6 | `admin` | Admin edit; `/api/sales/users`; email allowlist (`src/lib/adminAuth.ts:5-8`); **and self-signup (see P0-1)** | None | `/dashboard` (no admin landing) | Implemented; three competing definitions |
| 7 | `director_of_sales` | Admin assignment | — | `/dashboard` | Implemented. Counts as "admin" in 7 manufacturer/contractor files |
| 8 | `market_leader` | Admin assignment | — | `/dashboard` | Implemented. **Can create admin accounts** (`src/app/api/sales/users/route.ts:30-35`) |
| 9 | `sales_manager` | Admin assignment only | — | `/dashboard` | Half-wired: no CRM nav link (`src/app/components/Navbar.tsx:572,847`); UI level 4 vs server level 3 (`src/app/sales/layout.tsx:65-72` vs `src/lib/permissions.ts:17`) |
| 10 | `sales` | Admin assignment. "Employee" signup was meant to produce this but cannot | — | `/dashboard` | Implemented |
| 11 | `placement_partner` | Legacy. Assignment code is unreachable (`src/app/api/marketplace/partners/route.ts:61-69`). Self-settable through `PATCH /api/auth/me` | `placement_partners.onboarding_complete` | `/dashboard` (proxy intends `/placement` but reads stale metadata, `src/proxy.ts:386-400`) | Partially legacy |
| 12 | `manufacturer_partner` | **Never assigned by any code path** | — | — | Dead value. The real capability is a `manufacturer_partners` row |
| — | `employee` (UI only) | Signup chip and complete-profile (`src/app/complete-profile/page.tsx:9-15`) | — | Email signup **fails** (constraint). OAuth path maps it to `sales`, which is dropped, so the user becomes an operator | **Broken** |

## 3. Capabilities held outside the role column

| Carrier | Defined in | Granted by | Really is |
|---|---|---|---|
| `placement_partners` row | `097_marketplace_partners.sql:15-30` | Self-serve or admin | Locator-marketplace program enrollment |
| `placement_companies` / `placement_team_members` / invites | `097:55-80`, `src/lib/marketplaceTeam.ts` | Auto + invite | **The only org/team model**, and only for locators |
| `profiles.locator_status` | `src/lib/types.ts:67` | Admin | Lifecycle |
| `coffee_access_enabled`, `coffee_agreement_signed`, `coffee_application_status` | `src/lib/types.ts:58-60` | **Self-approved** by applying (`src/app/api/coffee/apply/route.ts:46-65`), despite the "admin-granted" comment in `src/lib/coffeeAuth.ts:20-24` | Entitlement held in flags |
| `profiles.storefront_tenant_id` | `167_storefront_customer_link.sql` | Invite/claim | Single-valued tenancy membership |
| `storefront_tenants.owner_profile_id` (unique) | `src/lib/storefront/tenants.ts` | Operator self-create | Single-owner org, **no staff** |
| `manufacturer_partners` row + 9-state status | `149_manufacturer_partners.sql` | Any user applies; admin moderates | Supplier program |
| `account_entitlements` | `119_lead_generator_access.sql:25-40` | Admin override | Generic design, **only one key ever used** |
| `lead_generator_subscriptions`, `location_service_subscriptions` | migrations | QuickBooks recurring / checkout | Subscriptions |
| `sales_markets`, `market_leaders`, `market_members` | `031_sales_markets.sql` | Admin | Internal territory hierarchy |
| `employees.role` (sales_rep, operations, support, …) | `033_team_pipelines.sql:7-17` | `/api/team` | **A second staff-role vocabulary**; `operations`/`support` have no app access |
| `workflow_assignments.role` | `125_workflows.sql:278-294` | CRM | Per-job responsibility. **Correctly modelled** |
| `profiles.is_provisional` | `src/lib/auth/provisionalAccount.ts` | Guest checkout | Unclaimed account, wrongly given role `operator` |
| `ADMIN_EMAILS` | `src/lib/adminAuth.ts:5-8` | Code deploy | Hard-coded super-admin (personal addresses in source) |
| Token-only actors (payroll, contractor onboarding, e-sign, coffee claim/quote) | `src/proxy.ts:61-73` | Emailed link | Accountless |

## 4. What each concept really is

| Concept | Current carrier | Should be |
|---|---|---|
| Platform authority | `admin` role + email list + `ADMIN_ROLES` set | A staff permission, managed in one table |
| Employee job / data scope | sales-family roles; `employees.role` | Staff role (+ market scope) |
| Customer persona | operator / locator / location_manager / requestor | The kind of business (organization) you belong to |
| Tenancy | `customer` + `storefront_tenant_id` | Relationship between two organizations |
| Program enrollment | partner roles + partner tables + four status columns | One enrollment record with one status vocabulary |
| Entitlement | coffee flags, LG subscription, `featured` | One entitlements table |
| Lifecycle | `locator_status`, `coffee_application_status`, `is_provisional`, … | Enrollment status |
| Responsibility | workflow assignments, attribution roles | Keep as is |

## 5. Conflations that hurt users today (VERIFIED)

1. **"Locator" exists three times.** Role `locator` lists locations through `user_listings`. The `placement_partner` program runs marketplace contracts at `/placement` with its own W-9/bank onboarding. `/locators` is the *customer* buying locator services. Someone who signs up as "Locator" can't accept marketplace contracts until they find and finish a separate onboarding. `src/lib/leadGeneratorAccess.ts:131` and `src/lib/marketplaceAuth.ts:56` disagree on who counts as a locator.
2. **"Admin" has three definitions**, and they disagree. An email-allowlisted admin with a non-admin DB role sees "Admin Panel" but gets 403 on `/sales` (`src/lib/salesAuth.ts:68-74`).
3. **"Business wanting vending" exists twice**: `location_manager` and `requestor`.
4. **Storefront shoppers end up in different states.** A new invitee becomes `customer` and is locked to the storefront. An existing `requestor` who accepts becomes `location_manager` and is not locked (`src/lib/storefront/enrollment.ts:358-366`). An existing operator who accepts is silently exempted from the contact gate (`src/proxy.ts:445-446`).
5. **Coffee buyers are classified as operators.** Coffee applications are keyed `operator_id`, and guest buyers get `role: "operator"`. They then hit operator gates, the Lead Generator paywall, "Featured Operator" upsells and automatic operator-listing creation (`src/app/api/auth/me/route.ts:165-196`).
6. **Two staff vocabularies** (`profiles.role` vs `employees.role`).

## 6. Missing account types

| Vision persona | Exists? |
|---|---|
| Prospective (new) operator | **No.** Same role as existing operators; nothing captures stage, fleet size or goals |
| Existing operator | Partial. No org, no seats, no fleet profile |
| Locator | Yes, three overlapping times |
| Coffee tenant (business buying coffee from VC) | Partial. Either a storefront `customer` of an operator, or an "operator" with coffee flags |
| Equipment manufacturer / distributor | Partial. Table + `/manufacturer/apply`; **no nav entry, no dashboard** |
| Product supplier (snacks, drinks) | **No** |
| Property owner / business wanting vending | Duplicated (`location_manager`, `requestor`) |
| Financing partner / lender | **No** |
| Sales rep | Yes |
| Affiliate / referral partner | **No.** Only a free-text `referring_sales_rep_name` at signup |
| Customer support / operations staff | **No** app access. Exists only in `employees.role` |
| Super admin | Implicit, via hard-coded emails |
| Organization / company account | Only for locator teams |

## 7. Multi-role today

- One identity can accumulate capabilities by accident: an operator can also be a placement partner, a coffee buyer, a storefront owner and a manufacturer. This is documented in `src/lib/marketplaceAuth.ts:19-30`.
- But an operator **cannot** also be a `locator` or `location_manager` without replacing their role. A staff member cannot also be a customer.
- **`ModeSwitch` is not a workspace switcher.** It toggles "Legacy" (`/dashboard`) vs "AI" (`/assistant`) (`src/app/components/ModeSwitch.tsx:6-35`).
- The only persona switcher is a `<select>` on the profile page that **replaces** the persona, with no confirmation and no handling of existing listings or subscriptions.
- Delegated staff access exists only for locator companies, and effectively for one company per person (`maybeSingle()` in `src/lib/marketplaceTeam.ts:24-31`).

## 8. Per-type summary against the brief

| Account type | Primary need | Current dashboard | Current nav | Revenue opportunity | Key improvements |
|---|---|---|---|---|---|
| Operator | Equipment, locations, financing, supplies | Generic `/dashboard` operator branch | Full public nav + generic user menu | Equipment sales, financing, location purchases, LG subscription, coffee | Split new vs existing guidance; operator workspace; remove leads/locator clutter |
| Locator | Find operator demand, list and sell locations, get paid | Generic `/dashboard` + `LocatorOnboarding` + `ListingPipeline`; real marketplace work at `/placement` | Same full nav (sees Machines, Financing, Coffee) | Commission on location sales | Merge the three locator concepts into one workspace with one onboarding |
| Business wanting vending | Get a machine or coffee placed | Generic non-operator branch | Full nav incl. "Your Leads", "Sell a Location" | Placement fees, coffee, location services | One "Business" type; tiny request-tracking workspace |
| Storefront customer / coffee tenant | Reorder coffee fast | Redirected to `/coffee/o/{slug}` | Trimmed top nav; user menu still lists irrelevant links that dead-end | Recurring coffee orders | Coffee workspace; multi-location; reorder |
| Manufacturer | List equipment, fulfil orders, get paid | **None** | **None** | Equipment GMV take rate | Supplier workspace |
| Sales / DOS / market leader / sales manager | Work leads and deals | Land on the customer `/dashboard` | Customer nav + CRM link (missing for sales_manager) | Internal | Land in `/sales`; separate staff shell |
| Admin | Run the platform | Lands on customer `/dashboard`; `/admin` is one 5,024-line page | Customer nav + Admin link | Internal | Dedicated admin workspace split by department |

## 9. Recommended structure (summary; detail in 04 and 07)

Use **identity + organizations + memberships + entitlements**:

- `profiles`: identity only.
- `organizations` with a `kind`: operator, locator company, business, supplier, lender, internal. Plus `org_members` (owner/admin/member/agent).
- `org_relationships`: e.g. a storefront customer of an operator. This replaces the single-valued `storefront_tenant_id`.
- `staff_roles`: merges the sales family, `employees.role` and the email allowlist.
- `entitlements`: extend the existing `account_entitlements`.
- `program_enrollments`: one status vocabulary for locator, placement, coffee and manufacturer approval.
- One server helper, `getActor()`, replaces the 7+ auth helpers and about 142 scattered `role ===` checks.

Persona becomes *the kind of organization you belong to*. Multi-role becomes *belonging to more than one organization*, which a workspace switcher selects.

---

# 04 — Role and Permissions Matrix

The "current" matrices show what the **server actually enforces**, from source review. Where enforcement is only in the UI, that is stated.

**Scope key:** own · assigned · org · mkt (marketplace-approved records) · all · none · UI (enforced only in the interface).

## 1. Current: customer and partner roles

| Role | View | Create | Edit | Delete | Approve | Assign | Export | Purchase | Sell | Receive payouts | Manage users | Manage settings |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Anonymous | Public listings; **operator profiles incl. bank fields**; route sellers' contacts; paid request fields; other users' requests via `user_id` | Leads, intake, onboarding uploads, **CRM document uploads to any account**, reviews (forged identity) | **Any vending request** (forged `x-user-id`) | **Any vending request** (forged) | none | none | none | Guest checkout (machines, locators, coffee) | none | none | none | none |
| Operator | own listings/requests; own contracts; mkt requests | listings, requests | own | own | none | none | none | leads, machines, coffee (if flag) | listings, routes | own payout fields (stored plaintext and **leaked**) | none | own profile, **own role** (to non-staff roles) |
| Locator (role) | own listings | listings (if approved, UI + one route) | own | own | none | none | none | Lead Generator **free** | locations | none | none | own profile, own role |
| Placement partner | mkt contracts; own submissions | submissions; tier proposals on **any** open contract | own | own | none | company team (owner/manager) | none | — | locations | Dwolla (own) | own company team | own |
| Location manager / requestor | own requests | requests | own | own | none | none | none | Lead Generator (paid), locator services | — | none | none | own, own role |
| Storefront owner | own tenant's customers, quotes, orders | quotes, invitations | own tenant | — | none | none | none | coffee | storefront | commission balance (own) | invite customers | own storefront |
| Storefront customer | own orders (proxy cookie lock, restrict-only) | orders | — | — | none | none | none | coffee from one tenant | — | none | none | none |
| Manufacturer | own onboarding, equipment, orders | equipment | own | — | none | none | none | — | equipment | Dwolla (own) | none | own |

## 2. Current: staff roles

| Role | View | Create | Edit | Approve | Assign | Payouts / money | Manage users |
|---|---|---|---|---|---|---|---|
| `sales` | Lists: own (inline per route). **Detail routes: any record by ID** | leads, orders | **any order by ID**, incl. process / invoice | none | none | own commissions (view) | none |
| `sales_manager` | Lists: team. Detail: any | — | workflows: any (status) | — | workflows: any | — | none (UI hides team pages; server allows) |
| `market_leader` | Lists: market. Detail: any | workflows | any by ID | manufacturer payment settle | workflows: any | commissions create / mark (elevated) | **Can create admin users** |
| `director_of_sales` | Lists: all. Workflows: assigned-only by design, **but edit-by-ID on any** | workflows | any by ID | manufacturer payment settle | any | commissions | none |
| `admin` (role **or** hard-coded email) | all | all | all | all | all | release payouts, mark paid, refunds | all |

**Self-escalation paths (current):**
- `POST /api/auth/signup-email` with any role, including `admin`.
- `PATCH /api/auth/me` to non-staff roles.
- Writing `profiles` directly through the PUBLIC policy, if it is live.

## 3. Target permission model

Four separate concepts, each stored once:

| Concept | Table | Example values | Who grants |
|---|---|---|---|
| **Staff role** (internal) | `staff_roles` | `support`, `ops`, `sales`, `sales_manager`, `market_leader`, `director_of_sales`, `finance`, `admin`, `super_admin` | Admin only, enforced in DB |
| **Organization membership** | `org_members` | `owner`, `admin`, `member`, `agent`, `viewer` | Org owner/admin |
| **Program enrollment** | `program_enrollments` | locator, placement, coffee, storefront, manufacturer, supplier; status `pending/approved/rejected/suspended` + reason | Self-apply; staff approve |
| **Entitlement** | `entitlements` | `lead_generator`, `coffee_purchase`, `storefront_owner`, `marketplace_locator`, `equipment_listing`, `featured` | Plan, subscription, program or admin override |

Persona is **the kind of organization** (`operator`, `locator_company`, `business`, `supplier`, `lender`, `internal`). There is no `role` column on the person.

## 4. Target matrix: customer workspaces

Actions are evaluated against the **active org** resolved server-side on every request.

| Workspace (org kind) × org role | View | Create | Edit | Delete | Approve | Assign | Export | Purchase | Sell | Payouts | Manage users | Settings |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Operator** owner/admin | org; mkt listings | org requests, listings, orders | org | org (soft) | — | org members to records | org (CSV) | ✅ equipment, locations, coffee, leads | ✅ routes, surplus locations | org (if selling) | ✅ org | ✅ org |
| Operator member | org | org | own + assigned | none | — | — | none | ✅ (within spend limit, D11) | — | none | none | none |
| **Locator company** owner/admin | org submissions; **mkt operator demand** | submissions | org | org (draft only) | — | agents to territories | org | — | ✅ locations | ✅ org (requires approved enrollment + payout setup) | ✅ org | ✅ org |
| Locator agent | own + assigned | submissions | own | own draft | — | — | none | — | ✅ via org | none (org receives) | none | none |
| **Business** owner/admin | org requests, orders, sites | service requests, coffee orders | org | org (soft) | — | members to sites | org | ✅ coffee, services | — | none | ✅ org | ✅ org |
| Business member (e.g. office manager at one site) | assigned sites | coffee orders (assigned sites) | own | none | — | — | none | ✅ (spend limit) | — | none | none | none |
| **Supplier / manufacturer** owner/admin | org listings, orders | listings | org | org (soft) | — | members | org | — | ✅ equipment / products | ✅ org (requires approved enrollment) | ✅ org | ✅ org |
| **Anonymous** | Teasers only (allowlisted public shapes) | Leads (rate-limited, CAPTCHA) | none | none | none | none | none | Guest checkout **creates a provisional account** | none | none | none | none |

## 5. Target matrix: staff

| Staff role | View | Create / Edit | Delete | Approve | Assign | Export | Money | Manage users | Settings |
|---|---|---|---|---|---|---|---|---|---|
| `support` | all customers (read-only, audited) | notes, tickets | none | none | none | none | none | resend invites, reset MFA | none |
| `ops` | fulfilment workflows | workflows, shipments | none | none | workflows | workflows | none | none | none |
| `sales` | **assigned** leads / accounts / orders (list **and** detail) | assigned | none | none | none | assigned | none | none | none |
| `sales_manager` | team | team | none | discounts ≤ limit | team | team | none | none | none |
| `market_leader` | market | market | none | discounts ≤ limit | market | market | none | none | none |
| `director_of_sales` | all sales | all sales | none | discounts | all sales | all sales | commission approval | none | none |
| `finance` | payments, invoices, payouts, commissions | refunds (audited), adjustments | none | payout release | none | ✅ | ✅ | none | finance settings |
| `admin` | all | all | soft-delete | program enrollments | all | ✅ | release (dual control above a threshold, D12) | staff + customers | platform |
| `super_admin` | — | — | hard delete (break-glass) | — | — | — | — | admins | — |

## 6. Enforcement rules (non-negotiable)

1. Every permission above is enforced in **one server policy function** (`can(actor, action, resource)`). Hiding navigation is cosmetic only.
2. **List and detail routes share the same scoping.** Today they diverge (09 P1-5).
3. Switching workspace changes the active org; **the server re-checks membership on every request**.
4. Privileged columns (staff role, enrollment status, entitlements, money state) are writable only by the service role, enforced by DB trigger.
5. Every money-state change and every staff read of customer financial data writes an **audit log** row.

---

# 05 — Current User Journeys

Traced from code (VERIFIED unless marked INFERRED). These describe what the code does today, not what was intended.

## 1. Global gates every signed-in user passes (`src/proxy.ts`)

1. **Storefront claim and lock** (`:335-391`). Runs on every cache miss for any non-admin user with no tenant. It **silently links** any pending storefront invite matching the user's email. An existing operator with a pending invite is then bounced from `/dashboard` to that storefront (`src/app/dashboard/page.tsx:336-342`).
2. **Placement-partner isolation.** Reads stale `user_metadata.role` (`:386-400`).
3. **Contact-on-file gate.** Requires phone + full mailing address before **any** protected page; otherwise `/complete-profile` (`:402-455`).
4. **Email-verified gate.** Trusts user-writable `user_metadata.provider` (`:457-480`).

The same completeness rule is implemented **three times**: proxy, dashboard (`dashboard/page.tsx:309-316`) and OAuth callback (`CallbackClient.tsx:241-254`).

## 2. Journeys

### 2.1 Operator (new and existing; no distinction exists)

```mermaid
flowchart TD
  A["/ → rewrites to /smart-coolers (placeholder copy)"] --> B["/signup role=operator<br/>12 fields, 10 required"]
  B -->|email| C["/api/auth/signup-email"] --> D["/check-email"] --> E["/verify-email<br/>no session created"] --> F["/login — redirect lost"]
  B -->|OAuth| G["/auth/callback → PATCH /api/auth/me<br/>auto-publishes a PUBLIC operator listing with made-up defaults"]
  F --> H{"contact gate"} -->|missing| I["/complete-profile — re-asks role + contact"]
  H --> J["/dashboard — ~12 equal-weight tiles, no primary action, one broken (Featured)"]
  J --> K["/browse-requests → buy lead → /your-leads"]
  J --> M["/coffee/apply (auto-approves) → /coffee → checkout"]
  J --> N["/request-location or /locators/[id]/checkout — two near-identical forms"]
  K --> O["Repeat: weekly digest (Mondays; 'daily' option never sends)"]
```

Deficiencies:
- No new vs existing question, no fleet size, no territory.
- The same hero ("Explore available listings and open requests") for every role.
- No checklist, no next best action.
- Public listing created without consent (`src/app/api/auth/me/route.ts:165-199`).
- `OperatorOnboarding`'s address step is unreachable because the proxy already forces the address (INFERRED dead code).

### 2.2 Locator

```mermaid
flowchart TD
  A["/signup?role=locator"] --> B["locator_status = pending_approval"]
  B --> C["verify → login → /dashboard: 'Account Under Review'"]
  C -.->|"admin alert defined but never sent (welcomeEmail.ts:86)"| ADM["admin notices only by chance"]
  ADM -->|approve| E["approval email → LocatorOnboarding + ListingPipeline"]
  ADM -->|reject| G["rejection email — dashboard STILL says 'Under Review'"]
  E --> H["/my-listings → sell"] --> I["edits profile → role resent → back to pending (bug)"]
  E -.->|"separate program, separate onboarding (W-9, bank)"| P["/placement marketplace contracts"]
```

Deficiencies:
- Approval isn't enforced server-side.
- The rejected state is mislabelled.
- Profile edits re-trigger pending (`src/app/dashboard/profile/page.tsx:152` + `me/route.ts:135`).
- Locators see business CTAs ("Post a Request", "Browse Operators").
- The real marketplace work lives at `/placement` behind a second onboarding.

### 2.3 Business wanting vending (`location_manager` / `requestor`)

```mermaid
flowchart TD
  A["Marketing (mostly gated)"] --> B["/signup role='Location Manager' (jargon) — full address"]
  B --> C["verify → login → /dashboard"]
  C --> D["/post-request — 4 steps, re-asks business + address, no prefill, no draft"]
  D --> E["vending_requests → visible to operators"]
  E --> F["/location-agreement/[token] email — GATED by allowlist bug"]
  C --> G["Lead Generator tile — paid, irrelevant to this persona"]
```

There is no status page for "operators interested in my request".

### 2.4 Coffee customer (direct)

```mermaid
flowchart TD
  A["/coffee — gated"] -->|anon| C["/login → /signup (12 fields) → verify → login"]
  A -->|guest| G["/coffee/guest-checkout — 21 inputs<br/>provisional user role=operator → claim email"]
  C --> D["/coffee/apply — re-asks 8 contact + 4 business fields"]
  D --> E["auto-approved"] --> F["/coffee/checkout — agreement not enforced by default"]
  F --> H["/coffee/orders — manual reorder; no standing order, no reminder"]
  D -->|rejected| R["dead end: 'contact us', no link"]
```

### 2.5 Storefront owner and storefront customer

```mermaid
flowchart TD
  O1["Operator → 'Set up my coffee storefront'"] --> O2["tenant created; pending unless coffee agreement signed"]
  O2 -->|pending| O3["badge only — no instructions, no admin alert, no approval email"]
  O2 -->|approved| O4["brand / pricing / invitations / quotes"]
  O4 --> I1["invite email (30-day token)"] --> C1["/coffee/invite/[token]"] --> C2["/signup?invite_token= — phone + address required; email not prefilled"]
  C2 --> C3["verify (although the token proves the email) → login → /coffee/o/[slug]"]
  W["Walk-in visitor at /coffee/o/[slug]"] --> W2["'Sign in to order' → 'Ask the operator for an invite' — dead end"]
```

### 2.6 Manufacturer / supplier

```mermaid
flowchart TD
  A["No signup option"] --> B["/manufacturer/apply → login → 'Create one' drops redirect"]
  B --> C["/signup defaults to operator → operator dashboard + auto operator listing"]
  C --> D["must know the URL /manufacturer/apply"]
  D --> E["6-step wizard (autosaves; good) — re-asks contact and addresses three times"]
  E --> F["submitted: no confirmation, no admin email"]
  F -->|changes requested / rejected| G["label only; admin's reason never shown; no email"]
  F -->|approved| H["/manufacturer/orders; no email; no nav entry; role stays 'operator'"]
```

### 2.7 Financing applicant

```mermaid
flowchart TD
  A["/financing — public, ~17 questions"] --> B["POST /api/financing"]
  B -->|email already has an account| X["409 'sign in and re-apply' — all answers lost"]
  B -->|guest| C["provisional user role=operator, no address"] --> D["'set password' link is a /coffee/claim URL"]
  B -->|qualified| E["/financing/complete-application — download PDF, re-upload"]
  B -->|not qualified| F["'team will reach out' — no timeline or status page"]
  D --> H["/login → /complete-profile re-asks contact → operator dashboard"]
```

### 2.8 Sales staff

The admin creates the user, and the credentials are emailed **in plaintext** (`src/lib/teamCredentials/emails.ts:88`). The user then lands on the **customer** `/dashboard`, passes the contact gate, and has to find `/sales` themselves. The self-serve "Employee" chip is broken on every path.

### 2.9 Contractor

`/careers` → staff review → `/onboarding/[token]` (6 steps) → `/payroll/[token]` (W-2/1099, TIN, bank) → credentials email.
- Name, email, phone and address are entered **three times**.
- The expired-link copy names a different brand ("Apex AI Vending").

### 2.10 Admin

Admins log in to the generic `/dashboard` and must navigate to a 14-tab, 5,024-line `/admin`. There is **no review-queue landing** for pending locators, manufacturers, storefronts, countersignatures or financing.

## 3. Lifecycle states

| State | Today | Verdict |
|---|---|---|
| Incomplete registration | `/complete-profile` re-asks account type + contact; "Employee" broken | Works badly |
| Unverified email | Gate page + resend; **no reminder email**; resend silently sends nothing past the first page of `listUsers()` (~50 users, INFERRED); re-signup blocked with "contact support" | Weak |
| Abandoned onboarding | Manufacturer and contractor wizards resume. Post-request, post-machine, financing and guest checkout keep no draft. **No nudges anywhere** | Poor |
| Returning users | Same generic dashboard every visit; no "continue where you left off" | Poor |
| Pending approval | Locator banner (no admin alert); storefront badge; manufacturer label; coffee auto-approve | Inconsistent |
| Rejected | Locator: email + wrong banner. Coffee: dead end. Manufacturer: no reason. Financing: vague | Poor |
| Suspended | Storefront tenant only. **Users have no suspend concept**: delete, or a 100-year ban fallback (`src/app/api/admin/users/[id]/route.ts:230-251`) | Missing |
| Newly approved | Locator and coffee emails exist; manufacturer and storefront none | Gaps |
| Adding a second capability | Profile role `<select>` **replaces** the persona | Architecture blocker |
| Unsigned required agreements | Coffee agreement unenforced by default; location agreements have reminders (exact one-hour windows); sales agreements, PPA and NCA have none | Gaps |

## 4. User-facing form inventory

| Route | Access | Fields (required) | Creates |
|---|---|---|---|
| `/signup` | public | 12 + role (10) | auth user, profile, verification token; intended (broken) lead + welcome email |
| `/complete-profile` | login | 7 + type | profile (+ auto operator listing) |
| `/dashboard/profile` | login | ~17 incl. **bank routing/account** | profile (role-reset bug) |
| `/request-location` | public | 11 (9) | sales lead + workflow |
| `/locators/[id]/checkout` | public | ~12 (8) | paid weekly booking |
| `/financing` | public | ~17 + 2 attestations | application, lead, provisional user, workflow |
| `/coffee/apply` | login | 12 | auto-approved application |
| `/coffee/checkout` | login | ~19 | order |
| `/coffee/guest-checkout` | public | ~21 | provisional user, order |
| `/post-request` | login | 10 over 4 steps | vending request |
| `/post-machine` | login | 15 (7) | machine listing |
| `/post-route` | login | 10 (9) | route listing |
| `/lead-intake` | login | ~22 | intake lead |
| `/location-intake` | login | ~21 + upload | location request |
| `/manufacturer/apply` | login | 6 steps, ~50+ | manufacturer partner, equipment, agreement, Dwolla |
| `/placement/onboarding` | session | 5 steps, ~12+ | placement partner, territories, bank, PPA |
| `/careers` | public | 5 (2) | job application (no confirmation email) |
| `/onboarding/[token]` | token | 6 steps | contractor onboarding |
| `/payroll/[token]` | token | ~25 | payroll profile (TIN, bank) |
| `/sign/[token]` | token | ~11 + signature | signed agreement |
| `/login`, `/forgot-password`, `/reset-password`, `/resend-verification`, `/coffee/claim/[token]` | public | 1-2 | session / token |
| `/coffee/storefront/*`, `/website-builder`, `/become-featured` | login | various | tenant, invitations, quotes, website request, (broken) subscription |

## 5. Lifecycle email inventory and gaps

| Email | Status |
|---|---|
| Email verification | Works (24h TTL; branded for storefronts) |
| Welcome email | **Effectively never sent for email signups** |
| Locator signup admin alert | **Defined, never called** |
| Locator approved / rejected | Works |
| Financing admin alert, pre-qual pass, set password | Works; no applicant receipt for the uploaded application |
| Coffee application approved | Redundant (auto-approve) |
| Coffee order / confirmation / shipped | Works |
| Storefront invite, welcome, quote, receipt, commission, payout, suspended | Works; **no tenant-approved email, no invite reminder** |
| Location agreement + 24h/72h reminders | Works; brittle one-hour windows |
| Invoice reminders (pre-due, due, overdue 3/7, admin 14) | **The only real reminder engine** |
| Weekly digest | Works; "daily" never fires; opt-in defaults to true |
| Workflow due-soon / overdue | **Cron not scheduled** |
| Team credentials | **Plaintext password** |
| Intake confirmations | Signed "VendHub" (third brand) |

**Missing entirely:**
- unverified-email nudges
- incomplete-profile nudges
- abandoned-wizard nudges (manufacturer, placement, financing PDF, payroll, contractor)
- invite-expiring notices
- storefront approved
- manufacturer submitted / approved / rejected / changes requested (with reason)
- careers application received
- first-value nudges ("3 new locations near you")
- coffee reorder reminders
- inactivity win-back

---

# 06 — Recommended User Journeys

## 1. Verdict on the proposed structure

Your proposal: a simple signup → "What brings you here?" → a purpose-built workspace per persona. That is **the right direction**, and the codebase supports it better than its current UX suggests. Three amendments, based on what the code and the business actually need.

### Amendment 1: build five customer workspaces, not eight

| Proposed | Recommendation | Why |
|---|---|---|
| New Operator + Existing Operator | **One Operator workspace**, two home-screen modes | Same data, same permissions, same marketplace. Only the *recommendations* differ. Separate workspaces would duplicate everything and force a migration when a new operator becomes established (which is the goal). Store `stage` on the org; switch the home layout on it |
| Coffee Tenant + Business Customer | **One Business workspace**, with Coffee as a program inside it | The coffee customer *is* a business hosting vending: same buyer, same site, same address. The code already proves the overlap (coffee buyers are mis-typed as operators; the smart-cooler checkout already upsells coffee). Splitting them hides the best cross-sell on the platform (coffee customer → smart cooler at the same site) |
| Locator | **Locator workspace** | Genuinely distinct job, payouts and compliance |
| Supplier | **Supplier workspace** (manufacturers + product suppliers + distributors) | One workspace; `supplier_type` drives catalog fields |
| Sales Representative + Administrator | **One Staff console**, departments by permission | Staff are not customers. One console (`/staff`) with sections shown by staff role. Avoids maintaining two internal apps |
| — | **Lender / financing partner** (later, Phase 7+) | Not needed until there's a lender integration |

The result is **five customer experiences + one staff console**, not eight apps. Each still feels like its own application, because navigation, home screen and language are all scoped to the workspace.

### Amendment 2: don't gate *most* functionality; gate the right things

Gate **acting** and **contacting**, not **seeing**. A marketplace that hides its inventory from Google has no organic acquisition. Teaser pages (city, category, price band, blurred specifics) should be public and indexed, with a value wall at the moment of action. See 02 §9.

### Amendment 3: progressive onboarding has to be built, not just designed

The current proxy blocks every protected page until a full mailing address exists (`src/proxy.ts:402-455`). Your three-step signup only works if that global gate is replaced by **per-action requirements**:
- address at checkout or shipping
- phone at the first human handoff
- W-9 and bank details at the first payout
- signed agreement before the first coffee order

## 2. Target registration flow

```mermaid
flowchart TD
  ANY[Any public page] -->|gated CTA carries intent + return_to| W[Value wall]
  W --> S1["Step 1 — Create your free account<br/>First name · Last name · Email · Password · Continue with Google"]
  S1 --> S2{"Step 2 — What brings you here?<br/>(pre-selected from the CTA)"}
  S2 -->|Start a vending business| OPn[Operator org, stage=new]
  S2 -->|Grow my vending business| OPe[Operator org, stage=established]
  S2 -->|Find and sell locations| LOC[Locator org + enrollment pending]
  S2 -->|Coffee or vending for my business| BUS[Business org]
  S2 -->|Sell equipment or products| SUP[Supplier org + enrollment pending]
  OPn & OPe & LOC & BUS & SUP --> V["Verify email — link signs you in"]
  V --> Q["1–3 intent questions (one screen)"]
  Q --> R["Return to return_to (the page they came from)<br/>else the workspace home"]
```

Rules:
- Step 1 has **five inputs** at most. Phone, address and company are not asked here.
- "Employee" is **removed** from public signup. Staff join by admin invite (magic link, no plaintext password).
- A verification link **signs the user in** and continues the flow.
- `return_to` and `intent` are stored server-side against the pending signup and survive OAuth, verification and device changes.
- One validated same-origin redirect helper, used everywhere.
- Guest checkouts (machines, coffee, locator service, financing) **create a provisional account of the right org kind** and send a "set your password" link. They never classify a buyer as an operator by default.

## 3. Per-persona target journeys

### 3.1 New operator: "Build my business"

```mermaid
flowchart LR
  A["Ad / SEO → 'How to start a vending business' page"] --> B["CTA: Get my launch plan"]
  B --> C["Signup (Step 1–2, intent pre-selected)"]
  C --> D["3 questions: ZIP · budget · machine interest"]
  D --> E["Home: Launch plan checklist<br/>1 Pick a machine · 2 Pre-qualify for financing · 3 Get a location"]
  E --> F["Machine page → checkout → on-site confirmation"]
  F --> G["'Where will it go?' → request a location (prefilled)"]
```

**First meaningful action:** financing pre-qual or machine checkout in under 10 minutes.

### 3.2 Existing operator: "Grow my route"

- Three questions: ZIP / service radius · number of machines · machine types.
- **Home:** "Location requests in your area" (live count + list), "Buy locations", "Add equipment", "Reorder supplies".
- No auto-created public listing. The operator opts in to the directory.

**First meaningful action:** view or purchase a location in their radius.

### 3.3 Locator: "Find operator requests"

- Questions: home territory (ZIP + radius), location categories.
- **Can browse operator demand immediately.** Approval gates *submitting for sale*, not looking.
- W-9 and bank collected **when the first sale is approved**. Agreements signed before the first submission.
- **Home:** Operator requests near you · My submissions (pending / sold) · Earnings.

**First meaningful action:** open an operator request and start a submission.

### 3.4 Business: "Get coffee or vending"

- Questions: business name · site address · what they want (coffee / vending machines / micro market / not sure).
- **Coffee path:** wholesale catalog → first order (shipping address at checkout; agreement inline before the first brewer order) → standing order offer.
- **Vending path:** service request → "N operators notified" status page → operator responses.
- Storefront invitees join an operator's storefront as a relationship on their Business org (email prefilled, no re-verification, the token proves the email). Walk-in visitors can **request access**.

**First meaningful action:** first coffee order, or a posted service request.

### 3.5 Supplier: "Manage listings"

- Questions: company · supplier type (equipment / products / both) · categories.
- **Home:** application status with the reviewer's reason when changes are requested; then Listings · Orders · Payouts.
- A draft listing preview is available **before** payout setup. Payout details are requested at approval.

**First meaningful action:** submit the application with one draft listing.

### 3.6 Financing applicant (any persona)

- The public form stays guest-capable.
- An existing email **attaches the application to the existing account** (no 409, no lost answers) and sends a magic link.
- A status page replaces "the team will reach out".

### 3.7 Staff

- Admin invite → magic link → **lands in `/staff`** on the section for their role:
  - sales → My pipeline
  - ops → Fulfilment queue
  - finance → Payments
  - admin → **Review queue** (pending locators, suppliers, storefronts, countersignatures, financing)

## 4. Lifecycle handling (target)

| State | Behaviour |
|---|---|
| Unverified | Reminders at day 1 / 3 / 7; re-signup offers "resend verification" |
| Abandoned onboarding | Every wizard saves drafts server-side; reminders at 1 / 3 / 7 days with a deep link to the exact step |
| Pending approval | Status card with what happens next, expected time and what they can do meanwhile; staff alerted instantly |
| Rejected | Reason shown; "Fix and resubmit" path; email |
| Changes requested | Field-level comments; email |
| Suspended | Read-only workspace with reason and contact; no data loss |
| Newly approved | Email + in-app checklist for the next three steps |
| Add a workspace | Profile menu → "Add a workspace" → Step 2 + its questions. Same identity, no new account |
| Unsigned agreement | Blocks only the specific action that needs it, with an inline sign step that returns to the action |
| Returning user | Lands on the last workspace used, with "Continue where you left off" |

---

# 07 — Dashboard and Navigation Design

## 1. Current state (VERIFIED)

| Surface | Today |
|---|---|
| Anonymous header | 3 dropdown groups, 9 links, plus Login, Get Started (outline) and **Request Location Services** (filled): **12 targets**. 6–7 of the 9 links lead to a login wall. The desktop nav collapses to a hamburger **below 1280px** (`src/app/components/Navbar.tsx:408`). An invisible "Legacy / AI Mode" spacer leaves a gap after the logo |
| Signed-in header | **The same 9 links for every role**, the same "Request Location Services" primary button (admins included), plus an 8–10 item user menu: **18–20 targets** |
| Storefront customer | Trimmed top nav; **user menu still lists links the proxy blocks** |
| Manufacturer | No nav entry anywhere |
| `/dashboard` (1,281 lines, every role) | Auto-rotating 6-slide promo carousel (5s) → "Welcome" hero ("Explore available listings and open requests" for everyone) → ~12 conditional tiles + **filler tiles that exist only to even out the grid** (`src/app/dashboard/page.tsx:980-1010`) → open requests → operators → a 6–8 panel marketing scroll. **No KPIs, nothing needing attention, no next step** |
| Sales CRM | 22 flat sidebar items mixing selling, HR (candidates, hiring, time clock) and configuration (templates, doc mapping) |
| Admin | One 5,024-line page: **14 tabs + 9 header buttons = 23 ungrouped entry points**. Opens on the Users table; no overview; "Workflow Backfill" sits beside "Users" |
| Floating "Get Financing" button | On every page, incl. login, legal and storefronts; **covers form fields and content on mobile** |
| Jargon in UI | "Legacy Mode", "Gondola Images", "tenant", "Hearth Financing", "PPs", and **four names** for the location-finder role (Placement Partner / Placement Provider / Locator / Location specialist) |

## 2. Design principles

1. **One workspace at a time.** Navigation, home, search, notifications and copy are scoped to the active workspace.
2. **Seven items or fewer** in any sidebar. Anything else goes under Settings or a grouped submenu.
3. **Every home answers three questions:** what needs my attention, what's my next step, how am I doing.
4. **Cross-sell lives in exactly two places:** "Add a workspace" in the switcher, and contextual post-action slots (see 12 §5). Never in global nav, never as a floating button.
5. **One light app theme.** Dark is used only for marketing heroes. One AA-compliant primary green token (`#15803D` or dark text on the bright green).
6. **One public term per concept.** Proposed: "Location Specialist" (the locator), "Coffee ordering page" (storefront), "Business" (location host).

## 3. Public header

```
[VC Vending Connector]   Solutions ▾   How it works   Pricing          Log in   [ Get started free ]
                          ├ Start a vending business
                          ├ Grow my vending business
                          ├ Find & sell locations
                          ├ Coffee for my business
                          ├ Vending for my workplace
                          └ Sell equipment or products
```

- Every link is a **public** page.
- One primary CTA: **Get started free**.
- The desktop nav shows from 1024px.
- No floating button.
- The wordmark is visible on mobile.

## 4. App shell with workspace switcher

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ [VC] [ Operator · Acme Vending ▾ ]        Search…                 ?   🔔3   JD ▾ │
│       ┌──────────────────────────────┐                                           │
│       │ ● Operator · Acme Vending    │  ← only workspaces the user belongs to    │
│       │   Business · Acme HQ (coffee)│                                           │
│       │   ─────────────              │                                           │
│       │   Staff console              │  ← only for staff                         │
│       │   + Add a workspace…         │  ← the one global cross-sell              │
│       └──────────────────────────────┘                                           │
├──────────────┬───────────────────────────────────────────────────────────────────┤
│ Home         │  NEXT STEP  2 location matches are waiting for your reply  [Review]│
│ Locations    │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐                   │
│ Equipment    │  │Placements│ │Open req.│ │On order │ │Supplies │                   │
│ Financing    │  │   12     │ │    3    │ │    1    │ │due 5/2  │                   │
│ Orders       │  └─────────┘ └─────────┘ └─────────┘ └─────────┘                   │
│ Supplies     │  Recent activity …                                                │
│ ──────────── │                                                                   │
│ Settings     │                                                                   │
│ Help         │                                                                   │
└──────────────┴───────────────────────────────────────────────────────────────────┘
```

**Switching rules:**
- The active org ID lives in a server-validated cookie.
- Every request re-resolves membership server-side.
- Switching changes context, never permissions.
- Each workspace has its own URL prefix (`/op/…`, `/loc/…`, `/biz/…`, `/sup/…`, `/staff/…`), so links are unambiguous and layouts can enforce the workspace server-side.

## 5. Navigation per workspace

| Workspace | Sidebar (≤7) | Home "next step" examples | Status cards |
|---|---|---|---|
| **Operator (new)** | Home · Launch plan · Equipment · Financing · Locations · Orders · Settings | "Pre-qualify for financing (2 min)" / "Pick your first machine" | Plan progress · Pre-qual status · Cart |
| **Operator (established)** | Home · Locations · Equipment · Financing · Orders · Supplies · Settings | "3 new location requests in your radius" / "Reorder supplies" | Placements · Open requests · On order · Spend |
| **Locator** | Home · Operator requests · My locations · Earnings · Training · Settings | "Finish your first submission" / "Add payout details to get paid" | Pending · Sold · Earned this month · Payout status |
| **Business** | Home · Coffee · Service requests · Sites · Billing · Support · Settings | "Reorder coffee: last order 26 days ago" / "An operator replied to your request" | Next delivery · Open requests · Brewers · Balance |
| **Supplier** | Home · Listings · Orders · Payouts · Settings | "2 orders to ship" / "Changes requested on your application" | Orders to fulfil · Live listings · Pending payouts |
| **Staff console** | Sections shown by staff role (§6) | Role-specific queue | Queue counts |

Locator "Messages" and coffee "Recurring orders" from your brief: messages fold into item threads (request, order) rather than a separate inbox until volume justifies one. Recurring orders live inside **Coffee**.

## 6. Staff console

```
Staff console
├ Review queue        (admin)   pending locators · suppliers · storefronts · countersigns · financing
├ Sales               (sales+)  My pipeline · Leads · Deals · Accounts · Orders
├ Fulfilment          (ops+)    Workflows · Shipments
├ Finance             (finance+) Payments · Invoices · Payouts · Commissions · Reconciliation
├ Marketplace         (admin)   Locations · Listings · Contracts · Ratings
├ Commerce            (admin)   Catalog · Coffee · Inventory
├ People              (admin)   Customers · Staff · Hiring
├ Content             (admin)   Homepage banners · Brands · Email templates
└ System              (admin)   Settings · Integrations · Backfills · Audit log
```

- **Separate the staff console from customer experiences.** Staff land in `/staff`, never on the customer dashboard.
- Departments see only their sections, enforced by staff role on the server.
- Split the 5,024-line admin page **section by section**, starting with the Review queue (new) and Users.

## 7. Remove, simplify, combine, emphasize

| Action | Items |
|---|---|
| **Remove** | Dashboard carousel, the marketing scroll and filler tiles on the dashboard; the floating financing button (replace with contextual slots); the "Legacy / AI Mode" switch (Vinnie becomes "Help" in the shell, if kept); the "Community" nav group; "Placement Providers" and "Get Your Own Vending Website" from the user menu; "Employee" and "Sales Rep" from signup |
| **Simplify** | Signup (5 fields); admin into grouped sections; CRM sidebar into Sell / Team / Hiring / Settings |
| **Combine** | `/locators` + `/request-location` → one "Get locations" flow with *Free consultation* and *Dedicated specialist (hourly)*. Brands + smart coolers + machine listings → one Equipment catalog. `/tools/lead-generator` + `/sales/lead-generator` → one |
| **Emphasize** | One primary CTA per screen; the next-step card on every home; real, sourced proof points |
| **Hide until relevant** | Payout setup (until first sale); agreements (until the action that needs them); storefront tools (until the coffee program is approved); financing (contextual on equipment pages, not global) |

---

# 08 — Onboarding Redesign

## 1. Principles

1. **Identity first, intent second, details only when needed.** Signup is five inputs; everything else is progressive.
2. **Ask once.** Every later form prefills from what we already know. No field is typed twice across signup, onboarding, checkout and payout.
3. **Gate actions, not pages.** Replace the global contact gate with per-action requirements.
4. **Every pending state has a next step, an ETA and a notification**, for the user *and* for staff.
5. **One engine for every application type**: one status vocabulary, one reminder scheduler, one notification matrix.

## 2. What to ask, and when

| Data | Today | Target moment |
|---|---|---|
| Name, email, password | Signup | Signup (Step 1) |
| Persona / intent | Signup chip (4 options, one broken) | Step 2 (5 options, pre-selected from the CTA) |
| Phone | Signup (required) + proxy gate | First human handoff (location request, financing, service request) or checkout |
| Full mailing address | Signup (required) + proxy gate | Checkout / shipping, or business site address for Business orgs |
| Company name | Signup (optional) | Step 3 questions for operator, business, supplier |
| Territory / ZIP / radius | Never (operator); scattered (locator) | Step 3 questions (operator, locator) |
| Fleet size, machine types, stage | Never | Step 3 questions (operator) |
| W-9 / TIN | Placement onboarding, payroll | First payout approval |
| Bank details | **Profile page, plaintext, publicly leaked** | First payout, through the processor (Dwolla funding source); never stored raw |
| Agreements | Various; coffee unenforced | Inline, immediately before the action that requires them |
| Sales-rep referral | Free text at signup | `?ref=` code captured as attribution; optional field at Step 3 |

## 3. Onboarding per workspace

| Workspace | Step 3 questions (one screen) | Required before first value | Deferred until |
|---|---|---|---|
| Operator (new) | ZIP, budget band, machine interest | — | Address at checkout; phone at first location request |
| Operator (established) | ZIP + radius, number of machines, machine types | — | Directory listing is opt-in, not automatic |
| Locator | Territory ZIP + radius, categories | Locator agreement before the **first submission** | W-9 + bank at **first approved sale**; ID check at approval if required (D5) |
| Business | Business name, site address, interest (coffee / vending / micro market) | — | Coffee supply agreement before the **first brewer order** |
| Supplier | Company, supplier type, categories | Supplier agreement before submitting the application | Bank at approval |

## 4. Onboarding checklist component

One reusable component per workspace home. It reads server-computed requirements, so it stays consistent with enforcement.

```
┌───────────────────────────────────────────────┐
│ Get set up                         2 of 4 done │
│ ✓ Create your account                          │
│ ✓ Tell us about your route                     │
│ ○ Browse 14 location requests near 75201  →    │
│ ○ Add payout details (needed to get paid) →    │
└───────────────────────────────────────────────┘
```

## 5. Unified application and lifecycle engine

Replace four status columns (`locator_status`, `coffee_application_status`, `manufacturer_partners.status`, `placement_partners.onboarding_complete`) with one table:

```
program_enrollments
  id, org_id, program (locator|placement|coffee|storefront|supplier)
  status (draft|submitted|changes_requested|approved|rejected|suspended)
  reason, reviewed_by, reviewed_at, submitted_at, current_step, data jsonb
```

**Notification matrix** (email + in-app), the same for every program:

| Event | Applicant | Staff |
|---|---|---|
| draft idle 1 / 3 / 7 days | reminder with deep link | — |
| submitted | confirmation + ETA | review-queue alert |
| changes requested | email with reason + link | — |
| approved | email + next-steps checklist | — |
| rejected | email with reason + resubmit path | — |
| suspended | email with reason + contact | — |

**Reminder scheduler:** generalize `src/lib/paymentReminders.ts` (the one reminder engine that works) into a `lifecycle_reminders` table processed by a single idempotent cron. Rules:
- "due at or before now and not sent", rather than exact one-hour windows
- a per-row lock

## 6. Specific fixes this redesign absorbs

These are listed in 17 as standalone quick wins, because they can ship before the redesign:
- Remove the "Employee" chip.
- Fix `signup-lead` auth so welcome emails and CRM leads are created.
- Stop resending `role` from the profile page (locator re-pending bug).
- Show "Rejected" correctly.
- Call the locator admin alert.
- Paginate `listUsers()`, or replace it with a profile lookup.
- Unify `next` and `redirect`; carry the redirect through signup, verification and complete-profile.
- Make the verification link sign the user in.
- Remove the auto-published operator listing.
- Make the storefront claim-by-email ask before linking.
- Stop the coffee "application" (auto-approve) and enforce the agreement at the first order.
- Prefill `/post-request` and `/coffee/apply` from the profile.
- Contractor onboarding and payroll prefill from the application.
- Staff invited by magic link, not a plaintext password.
- Show manufacturer rejection and changes-requested reasons, and send emails.
- Financing: attach to an existing account instead of returning 409.

## 7. Success measures

These need the instrumentation in 12:
- Signup completion: Step 1 → Step 2 → verified.
- Median time to first meaningful action per workspace.
- Onboarding checklist completion at day 7 per workspace.
- Pending-approval median review time (staff SLA).
- Abandoned-wizard recovery rate after reminders.

---

# 09 — Access Control and Data Isolation

**Method.** A defensive source review of `src/proxy.ts`, all 485 `route.ts` handlers (inventoried by script), the auth helpers, 211 migrations and the storage policies.
- No live system was probed.
- **CONFIRMED** means read in code or migration text, and for the starred items independently re-checked by the lead auditor.
- **NEEDS LIVE CHECK** means it depends on production database state or environment variables that are not visible from the repo.
- No exploit steps are included. Each finding states the defect and a defensive fix.

## 1. How authorization works today

```mermaid
flowchart LR
  B[Browser<br/>168 client pages] -->|fetch /api/*| P[proxy.ts]
  P -->|pages: allowlist gate,<br/>verification + contact gates| PG[Page]
  P -->|/api/*: NO auth gate<br/>only storefront-customer lock| R[485 route handlers]
  R -->|each route self-authorizes via<br/>7+ helpers reading profiles.role| H{auth helper}
  H --> SR[supabaseAdmin<br/>service role — bypasses RLS<br/>used in 421/485 routes]
  SR --> DB[(Postgres)]
  B -.->|public anon key in bundle| DB
```

What this means:
1. **Page gating is user experience, not security.** Pages are client components that call APIs, and the proxy does not authenticate `/api/*` (`src/proxy.ts:194-215`, matcher `:337-350`).
2. **Every API route must authorize itself.** 421 of 485 routes then read and write with the service role, so **RLS is not a second line of defense**.
3. **`profiles.role` is the root of trust.** Every helper decides access from it: `getAdminUserId` 227 calls, `getSalesUser` 191, `getUserIdFromRequest` 106, `getPlacementPartner` 29, `getWorkflowActor` 20, `getCoffeeUser` 18. Anything that lets a user write `role` defeats the whole model.
4. **The public anon key ships to every browser.** Any table whose RLS is off, or whose policy is `USING (true)` for PUBLIC, is directly reachable.

## 2. P0 findings (fix before any other work)

| ID | Finding | Evidence | Impact | Defensive fix |
|---|---|---|---|---|
| **P0-1*** | **Self-registration can create an `admin`.** The signup route used by the UI writes the client-supplied `role` to `profiles` with the service role, with no allowlist. The DB constraint permits `admin`. | `src/app/api/auth/signup-email/route.ts:19, 99-115`; `supabase/migrations/180_profiles_role_customer.sql:22-29`; `src/lib/adminAuth.ts:33-41` | Full platform compromise. Also the `handle_new_user` trigger trusts `raw_user_meta_data->>'role'` (`supabase/schema.sql:38`; live state NEEDS LIVE CHECK) | Server-side allowlist of self-selectable personas. Never read role from user metadata. A DB trigger that rejects role changes unless the caller is `service_role` |
| **P0-2*** | **`profiles` RLS policy applies to everyone.** `service_role_full_access_profiles` is `FOR ALL USING (true) WITH CHECK (true)` with **no `TO service_role`**, so it applies to PUBLIC. Never dropped. | `supabase/migrations/072_profiles_admin_access.sql:8-11`; same pattern in `053_location_agreements.sql:35`, `063_time_entries.sql:27-30`, `077_non_circumvention_agreements.sql:34` | If live: anyone with the anon key can read all profiles and update any profile, including `role`, payout fields and flags | `DROP POLICY`; owner-scoped SELECT/UPDATE; column-level `REVOKE UPDATE` on privileged columns; verify with `pg_policies` |
| **P0-3*** | **Operators' bank routing and account numbers are returned to anonymous callers.** `select("*")` on `profiles`, stripping only Stripe IDs (and contact fields for non-featured operators). | `src/app/api/operators/[id]/route.ts:11-40`; `src/app/api/operators/route.ts:58-84`; plaintext columns from `079_seller_payout_info.sql:7` | Financial PII disclosure. Probable notification obligations depending on jurisdiction (legal call) | Explicit column allowlist on every public read. Move bank data to a service-role-only table, or better, to the payout processor (Dwolla funding source) and **stop storing raw account numbers** |
| **P0-4*** | **QuickBooks OAuth callback is unauthenticated and ignores `state`.** It deletes the current connection and stores tokens for whichever company completes OAuth. | `src/app/api/quickbooks/oauth/route.ts:12-15` (state generated, never stored); `src/app/api/quickbooks/oauth/callback/route.ts:38-40` | The accounting/invoicing connection can be replaced; invoices and payment links could point to a foreign QuickBooks company | Bind `state` to the admin session (httpOnly cookie), verify on callback, require an admin session, confirm the expected realm before replacing |
| **P0-5*** | **Identity taken from a client-controlled header.** | `src/app/api/reviews/route.ts:23`; `src/app/api/requests/[id]/route.ts:102,142` | Forged reviews as any user; edit/delete any vending request | Use `getUserIdFromRequest` |
| **P0-6** | **41 tables have no `ENABLE ROW LEVEL SECURITY` in any migration**, with no REVOKE from anon. Includes `employees`, `employee_documents`, `candidates`, `candidate_documents`, `pipeline_payments`, `coffee_orders`, `coffee_applications`, `agreement_tokens`, `esign_documents`, `locations`, `intake_leads`, `email_logs`. | Migration scan (full list in the reviewer notes; summarized in 13) | NEEDS LIVE CHECK. If live: anonymous read/write of employee PII, payment records and bearer tokens | Enable RLS deny-by-default on every public table; REVOKE ALL from anon/authenticated where only the service role reads; CI posture test |
| **P0-7** | **A credential is committed to git.** `legacy/lead gen yelp api key` (129 bytes, token-shaped). `legacy/leads.csv` holds 500 business contact rows. | `git ls-files legacy` | Credential abuse; data exposure | Revoke and replace the key at the provider; delete `legacy/`; purge from history |

\* Re-verified directly by the lead auditor, in addition to the reviewer.

## 3. P1 findings

| ID | Finding | Evidence | Fix |
|---|---|---|---|
| P1-1 | Users can switch their own role to `locator`, `placement_partner`, `manufacturer_partner` or `customer` through a **denylist** | `src/app/api/auth/me/route.ts:99-133`. `locator`/`placement_partner` grant free Lead Generator (`src/lib/leadGeneratorAccess.ts:39-47,163`) and pass the placement-partner check (`src/lib/marketplaceAuth.ts:56`) | Allowlist; persona change becomes "add a workspace", which creates a pending enrollment |
| P1-2 | `GET /api/auth/me` auto-creates profiles using `user_metadata.role` and excludes only `admin`/`sales`, so `director_of_sales`, `market_leader` and `sales_manager` are reachable | `src/app/api/auth/me/route.ts:39-42` | Never derive role from user metadata |
| P1-3 | `market_leader` can create `admin` users | `src/app/api/sales/users/route.ts:30-35` | Only admins create staff; admins cannot be created via the sales API |
| P1-4 | Admin granted by hard-coded email list; `/api/auth/signup` creates **email-confirmed** accounts for any address | `src/lib/adminAuth.ts:5-8`; `src/app/api/auth/signup/route.ts:19-24` | Remove the list after backfilling staff roles; delete the unused confirmed-signup route |
| P1-5 | **Sales reps can act on any record by ID.** List routes scope rows inline by role (e.g. `src/app/api/sales/leads/route.ts:16-26`), but about 23 detail and mutation routes do not (process order, invoice remaining, lead emails, agreement send) | e.g. `src/app/api/sales/orders/[id]/process/route.ts`, `.../locations/invoice-remaining`, `src/app/api/sales/leads/[id]/emails`. The intended central helper `filterByRole` in `src/lib/permissions.ts` exists but is imported nowhere | Central `assertCanAccess(actor, table, id)` used by list and detail routes alike |
| P1-6 | PayPal and PandaDoc webhooks verify **only if** the secret env var is set. PandaDoc compares the header to the raw secret rather than an HMAC of the body | `src/app/api/webhooks/paypal/route.ts:7-22, 95-104`; `src/lib/pandadoc.ts:175-183` | Fail closed; correct HMAC with constant-time compare; for PayPal, re-fetch the capture before marking paid |
| P1-7 | Anonymous upload of "contract/receipt/order_pdf" documents attached to any sales account or order | `src/app/api/intake/upload/route.ts:15-75` | Require a lead-scoped token or a staff session |
| P1-8 | Customer contracts, order PDFs and pricing proposals live in **public** buckets with anon list policies | `documents`, `sales-documents`, `document-templates` (`013_documents_bucket.sql`); `src/app/api/sales/orders/[id]/send/route.ts:83-90` | Private buckets, short-lived signed URLs, path-scoped insert policies |
| P1-9 | Sales order PATCH lets the client set `payment_status`, `deposit_paid`, `total_value`, `invoice_status` | `src/app/api/sales/orders/[id]/route.ts` (~95-110) | Money state changes only from payment events or an audited admin action |
| P1-10 | Workflow mutations (incl. `payment-status`) check role but not assignment | `src/app/api/workflows/[id]/payment-status/route.ts:39-70` | Apply `canViewWorkflow` to mutations |

## 4. P2 findings

- Crons fail open when `CRON_SECRET` is unset; two also accept the secret as `?secret=`, which gets logged (`src/app/api/cron/verification-reminders/route.ts:6-9`, `inventory-digest:260-267`, `workflows/due-soon:79-84`).
- The email-verification gate trusts the user-writable `user_metadata.provider` and does not cover APIs (`src/proxy.ts:457-480`).
- Yahoo OAuth `state` is unsigned (`src/app/api/auth/yahoo/callback/route.ts:45-50`).
- Bearer tokens without expiry (`agreement_tokens`, location agreements, NCAs). `agreements/token/[token]` returns location decision-maker contact details indefinitely.
- Non-constant-time secret comparisons (QuickBooks, PandaDoc).
- Placement partners can file tier proposals on any open contract.
- Storefront claim-by-email combined with auto-confirmed signup lets an unverified account claim someone else's invite.
- No rate limiting or CAPTCHA on login, signup, lead forms, careers uploads or guest checkout. Login is proxied through the server, so Supabase sees Vercel IPs. The assistant limiter fails open on DB error.
- No security headers (CSP, HSTS, frame-ancestors) in `next.config.ts`.

## 5. What is done well (credit where due)

- Dwolla webhook HMAC fails closed with a constant-time compare. QuickBooks webhook HMAC fails closed and is idempotent on `event_id`.
- Admin routes spot-checked are properly guarded.
- Token portals use 256-bit random tokens.
- Checkout prices are computed server-side.
- Storefront quotes are scoped to the owner's tenant.
- Newer modules (commerce, assistant, business plan) ship **migration posture tests**. That is the right pattern to extend platform-wide.

## 6. Data isolation by data class

| Data class | Where | Current isolation | Gap |
|---|---|---|---|
| Identity & contact | `profiles` | Public SELECT in baseline schema; PUBLIC FOR ALL policy (072) | Anyone may read it; possibly anyone may write it |
| Payout bank details | `profiles.payout_*` (plaintext) | None effective | Public API leak (P0-3) |
| Employee / candidate PII | `employees`, `candidates`, documents tables | No RLS in migrations | P0-6 |
| Payments | `pipeline_payments`, `coffee_orders` | No RLS in migrations; PayPal fail-open | P0-6, P1-6 |
| Contracts & proposals | Public storage buckets | URL = access, forever | P1-8 |
| CRM leads & orders | Service-role routes | List scoping only | P1-5 |
| Storefront customer data | `storefront_*` | Tenant-scoped in code | Good; single-tenant customer model limits growth |
| Assistant data | `assistant_*` | RLS + REVOKE + posture tests | Good reference implementation |

## 7. Target access-control architecture

1. **One actor resolver.** `getActor(req)` returns `{ userId, staffRole, activeOrg, orgRole, entitlements }`. It replaces the 7+ helpers and about 142 inline role checks.
2. **One policy layer.** `can(actor, action, resource)` with explicit scopes: own, assigned, org, marketplace-approved, all. Every route calls it. A test fails the build if any `route.ts` neither calls it nor appears on an explicit `PUBLIC_API` list.
3. **Privileged columns writable only by the server.** Enforced by a DB trigger, not by route code.
4. **RLS deny-by-default on every table.** Service-role-only tables get `REVOKE ALL FROM anon, authenticated`. A migration posture test fails CI on any table without RLS or with a PUBLIC `USING (true)` policy.
5. **Generated database types.** Column mistakes in the 421 service-role routes then become compile errors.
6. **Workspace switching changes context, never permissions.** The server re-resolves membership on every request from the requested org ID; the client never asserts it.

## 8. Immediate owner actions (no code required)

1. Revoke the Yelp key.
2. In the Supabase SQL editor, run read-only checks:
   - `select polname, roles, cmd, qual from pg_policies where tablename='profiles';`
   - `select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;`
3. Confirm that `PAYPAL_WEBHOOK_ID`, the PandaDoc webhook secret and `CRON_SECRET` are set in production.
4. Review whether any `profiles.role='admin'` rows exist that staff did not create.
5. Get legal advice on whether the payout-data exposure requires notifying anyone.

---

# 10 — Product Simplicity Review

This review applies a simplicity-first product philosophy: clarity, focus, and every element earning its place. It is an analytical exercise. No quotations are attributed to anyone.

**Evidence:**
- Public pages rendered locally at 1440×900 and iPhone 13 with placeholder backend credentials. 73 screenshots; a representative set is copied to `docs/platform-audit/screens/`.
- Signed-in screens reviewed in code, since they cannot render without a real Supabase project.
- Grey product images, "Locators coming soon", the empty careers list and the blank financing calculator are attributed to placeholder data or blocked third-party hosts. They are **not** counted as defects.

## 1. The questions, answered

| Question | Answer |
|---|---|
| Immediately understandable? | **No.** Signed-out `/` is a smart-cooler store, so visitors read the company as a cooler seller. The platform story ("everything your vending business needs") lives in a homepage component that never renders. |
| Intuitive without instructions? | **No.** Two pages share the headline "Request Location Services" but run different flows. "Sell a Location" opens a browse page. "Legacy Mode" is the label for the main app. |
| Does every page have a clear purpose? | **No.** The dashboard is an advertising page with tiles; the homepage is a product page. |
| Does every button deserve to exist? | **No.** 12 header targets for visitors and 18–20 for members; filler dashboard tiles; a floating financing button on login and legal pages. |
| Are we making users think? | **Yes.** Persona choice uses internal vocabulary ("Location Manager", "Employee"); four names for one role; signup asks for a mailing address before any value. |
| Visually cohesive? | **Partly.** Good type and card style, undermined by dark → light → cream themes in one coffee purchase, navy careers over a black footer, two brand greens and 1,000+ ad-hoc green classes. |
| Too many choices? | **Yes.** Six competing CTAs on the homepage; nine location entry points; four ways to buy a machine. |
| Premium? | **Not yet.** Placeholder stats render live; an orphan "A cooler for every space" heading with no content; a pulsing floating button; a second brand ("Apex AI Vending") on a lead form; a doubled page title. |
| Intentionally designed? | Individual components, yes. The product as a whole, no. It reads as features accreted one at a time. |
| Understood in five seconds? | **No.** |
| Can users identify the next step? | **No.** No next-step card on any home. |
| Could half the visible complexity go? | **Yes, more than half.** See §3. |
| Forced to understand internal structure? | **Yes.** Users must learn "placement providers", "storefronts", "tenants", "Location Services vs Request Location vs Available Locations", and which of three locator programs they belong to. |
| Does it inspire confidence? | Undermined by placeholder numbers, broken links (gated sitemap pages, gated emailed links), and a login wall behind most navigation. |
| Would someone be excited to use it? | The ingredients are there (real equipment, coffee, financing, locations); the presentation hides them. |

**The benchmark in your brief** (a locator, a coffee customer and an operator can each use the product for six months without understanding the other two) is **failed today**. Every signed-in user sees the same navigation, covering placements, locations, coffee, websites and machines, and the same dashboard marketing scroll.

## 2. Screen by screen

| Screen | Remove | Simplify | Combine | Emphasize | Redesign | Hide until relevant |
|---|---|---|---|---|---|---|
| **Homepage** (`/` → `/smart-coolers`) | Placeholder stats; orphan section; floating button | — | — | One CTA: "Get started free" | **Replace** with a platform homepage + "What brings you here?" picker; keep smart coolers as a product page | — |
| **Header** | Community group; duplicate Location Services links; mode-switch spacer | 3 groups → "Solutions" + How it works + Pricing | — | Signup as the primary button | Workspace-aware when signed in | — |
| **`/locators` + `/request-location`** | Duplicate H1; "Apex AI Vending" | 11 fields → ZIP, machine type, contact | **One "Get locations" flow** with two options | Honest "not guaranteed" copy (already good) | — | Rates and headshots unless locators consent |
| **`/financing`** | "Back to Dashboard" for visitors; vendor name "Hearth" | Felony / bankruptcy / net-worth questions move to the lender step | — | A payment calculator first | Calculator → 3-field soft pre-qual | Sensitive declarations |
| **`/login`** | Floating button; full marketing nav | — | — | Context line when redirected ("Sign in to see 43 locations near you") | Skip link; labelled inputs | — |
| **`/signup`** | Employee chip; Sales Rep field; address; phone | 12 → 5 inputs | — | Progress (1 Account · 2 About you · 3 Set up) | Intent step with plain-language options | Everything else |
| **`/dashboard`** | Carousel; marketing scroll; filler tiles | — | — | Next-step card; 3–4 status cards | **One home per workspace** | Irrelevant tiles (by workspace) |
| **Coffee browse → checkout → storefront** | — | — | — | Reorder / standing order | **One light commerce theme** | Agreement until the first brewer order |
| **Sales CRM** | Hidden Pipelines routes | 22 items → 4 groups | — | My pipeline | — | HR and config under their own groups |
| **Admin** | "Gondola Images" naming; "Workflow Backfill" at top level | 23 entry points → grouped sidebar | — | **Review queue home** | Split the 5,024-line page | Maintenance tools under System |

## 3. Visible complexity that can go (approximate halving)

| Area | Today | Target |
|---|---|---|
| Header targets (visitor) | 12 | 5 |
| Header + menu targets (member) | 18–20 | ≤ 7 sidebar + switcher + profile |
| Signup inputs | 12 (10 required) | 5 |
| Location entry points | 9 | 2 (marketplace, "get locations") |
| Ways to buy a machine | 4 | 1 |
| Dashboard sections | ~6, mostly promotional | 3 (next step, status, activity) |
| Admin entry points | 23 ungrouped | ~9 grouped sections |
| Names for the locator role | 4 | 1 |
| Brand names in customer copy | 3 | 1 (legal entity named in the footer only) |
| Surface themes | 4+ | 2 (light app, dark marketing hero) |

## 4. Accessibility (must-fix, as part of "premium")

- White text on `#22C55E` ≈ 2.3:1 **fails WCAG AA** on every primary button. Use `#15803D` (~5:1) or dark text.
- Signup inputs (and, INFERRED, the other forms in the same style) have **no programmatic labels**. The same applies to login.
- No skip link; 7 tab stops before the login form.
- Validation errors aren't announced (0 `aria-invalid` repo-wide).

## 5. Representative screenshots

Copied to `docs/platform-audit/screens/`:
- `mobile-folds-montage.png`: signup, financing, both location pages, privacy on mobile. Shows the Employee chip, "Back to Dashboard" shown to visitors, duplicate location headlines, the second brand, and the floating button covering fields.
- `home-scrolled-desktop.png`: the live homepage (smart-cooler store).
- `signup-desktop.png`, `login-desktop.png`, `nav-marketplace-dropdown-desktop.png`, `nav-drawer-mobile.png`.

---

# 11 — First-Principles Review

An analytical exercise using a five-step discipline: question every requirement → delete → simplify → accelerate → automate. It is not an impersonation of anyone.

## 1. Question the requirements

| Requirement as built | Question | Finding |
|---|---|---|
| Five ways to acquire a location (pay-per-lead, P2P listings, placement contracts, weekly Location Services, three intake forms) | What outcome? *An operator gets a placed location; a locator gets paid.* | One outcome, five products, three "locator" identities. **Pick two models at most** (D4) |
| Four ways to buy equipment, nine checkout endpoints, two catalogs | What outcome? *A buyer pays for a machine and it ships.* | **One catalog, one checkout** |
| More than seven agreement stores + PandaDoc | What outcome? *A signed, retrievable document bound to a transaction.* | **One agreement engine** |
| Five payout rails, three commission ledgers | What outcome? *The right party is paid the right amount, auditably.* | **One ledger, one payout rail** (Dwolla), one commission model |
| Coffee "application" | Why does it exist if it auto-approves? | **Delete it.** Enforce the agreement at the first order |
| Payroll, time clock, HR onboarding in a marketplace | Why build HR software? | **Delete.** Use a payroll provider; it removes the most sensitive data on the platform |
| A global address gate before any page | Why does browsing need a mailing address? | **Delete.** Ask at checkout |
| 12-field signup | Which fields are needed to create an identity? | Five |
| Email verification, then log in again | Why ask for the password twice? | The verification link signs you in |
| Hard-coded admin emails | Why is authority in source code? | One staff-roles table |
| Seven-plus auth helpers, ~142 inline role checks | Why seven definitions of "who can do this"? | One `getActor()` + one `can()` |
| A 5,024-line admin page | Why one page for every department? | Staff console split by department |
| Assistant, business plans, commerce quotes (~100 files, flag-off) | Is it earning its maintenance? | Go/no-go (D8). If no, archive |
| Pipelines (PayPal + PandaDoc) parallel to deals → orders | Why two CRMs? | Migrate open items; delete |
| Inventory forecasting | Is the volume there? | Pause until coffee volume justifies it |

## 2. Delete (candidate list; each needs a check that nothing is live first)

- **Code and features:**
  - `legacy/` (and purge the committed key)
  - `HomePageClient.tsx`, or rebuild it as the new homepage
  - the `/listings/new` stub
  - `/machines-for-sale` index redirect
  - `/tools/lead-generator` *or* `/sales/lead-generator` (keep one)
  - Pipelines + PayPal + PandaDoc
  - `HearthBanner.tsx`
  - the coffee application
  - legacy `/api/auth/signup`
  - Yahoo OAuth (low value, extra attack surface)
  - the "Legacy / AI mode" switch for anonymous users
- **Tables:** `financing_requests`, `machine_orders`, `machines`, `payment_allocations`, generic `subscriptions`, `sales_lead_activities`, `sales_account_merges`, `email_templates_v` v1, Stripe columns.
- **Libraries:** `permissions.ts` (unused; replace with the new policy layer), `pipelineTypes.ts`, `supabaseMiddleware.ts`, `locations/access.ts`.
- **Roles:** `requestor` (merge into business), `manufacturer_partner` (dead), `placement_partner` as a role (it is an enrollment), `employee` UI option.

## 3. Simplify what remains

| Area | From | To |
|---|---|---|
| Identity | One `role` column doing five jobs + nine side mechanisms | Profile + orgs + memberships + enrollments + entitlements + staff roles |
| Authorization | 7+ helpers, inline checks, RLS bypassed | `getActor` + `can`, RLS deny-by-default as a backstop, generated types |
| Navigation | One nav for everyone | Workspace-scoped nav (5–8 items each) |
| Dashboards | One 1,281-line dashboard with role branches | One home per workspace, built from shared cards |
| Email | 42 clients, 43 inline HTML builders, 3 brands | One notification service with templates, one brand, configured recipients |
| Checkout | 9 endpoints | One checkout service with product-line adapters; on-site confirmation |
| Money | Cents and dollars mixed | Integer cents everywhere |
| Pages | 168 client pages fetching APIs | Server components for reads; client components only where interactive |

## 4. Accelerate

- **Generated Supabase types** turn hundreds of runtime schema bugs into compile errors.
- **A rebuildable schema** (baseline migration from production + Supabase CLI) enables real staging, preview databases and migration CI.
- **E2E smoke tests** for the five core journeys let changes ship without fear.
- **Lighter pre-push hook.** Move the full build to CI so the hook isn't bypassed.

## 5. Automate (and what must stay human)

| Automate | Keep human (with tooling) |
|---|---|
| Lifecycle reminders (verify, abandon, invite expiry, reorder) | Locator, supplier and storefront approval decisions (queue + SLA) |
| Standing coffee orders and low-stock nudges | Financing decisions (lender) |
| Location request → marketplace publication on intake | Location quality review before sale |
| Payment confirmation for every product line via webhook | Refunds above a threshold; payout release above a threshold (dual control) |
| RLS / auth-coverage posture tests in CI | Role grants to staff |
| Duplicate-account detection at signup (DB lookup, not `listUsers`) | Account merges |
| Monitoring and alerting on cron, webhook and email failures | Incident response |

## 6. What breaks at 10× and 100,000 users

| Scale | Breaks first | Fix |
|---|---|---|
| 10× | Capped and unpaginated lists (only 9 routes paginate; PostgREST's 1,000-row default truncates silently); dashboards show wrong totals; the admin monolith slows; unindexed FK joins | Pagination + DB-side aggregation; indexes on FK columns |
| 10× | Duplicate-email detection and resend-verification (`listUsers()` first page only) | Query `profiles` by email |
| 100k | Supabase Auth rate limits (all logins proxied from Vercel IPs; 3–4 auth round trips per request) | Client-side sign-in; one cached actor per request |
| 100k | Hourly whole-table cron scans; email provider limits with no queue; fire-and-forget emails lost | Batched, idempotent jobs; an outbound email queue; `after()` |
| 100k | Nobody notices any of the above | Error tracking, structured logs, uptime and cron alerts |
| Any scale | Breach blast radius: payroll / TIN / bank data in the same database as a public marketplace with weak RLS | Remove payroll; tokenize bank data; RLS deny-by-default |

## 7. The simplest architecture that meets the long-term goal

**One Next.js app, one Postgres**: the current stack, kept. Inside it, four layers:
1. **Identity and workspaces:** orgs, memberships, staff roles.
2. **Programs and entitlements:** what an org may do.
3. **Shared domain services:** catalog + checkout, locations, agreements, ledger + payouts, notifications, events.
4. **Thin workspace shells:** Operator, Locator, Business, Supplier, Staff, each a route group with its own layout, navigation and home.

No microservices. No rewrite.

---

# 12 — Revenue and Conversion

No performance metrics are stated here. **None can be measured today** (see §4).

## 1. Revenue map (as implemented)

All customer money comes in through QuickBooks invoices (`src/lib/paymentProvider.ts` returns only `"quickbooks"`), except pipeline payments via PayPal.

| # | Transaction | Pricing | Recurring? | Payment confirmation | Status |
|---|---|---|---|---|---|
| R1 | Lead purchase (`vending_requests`) | price + 5% broker + 2.9% processing | No | QuickBooks webhook | Functional*; paid fields leaked by the public API |
| R2 | Machine buy-now (`machine_listings`) → manufacturer payout via Dwolla | price + delivery + 5% + 2.9% | No | Webhook; payout on shipped + settled | Functional* |
| R3 | **Smart-cooler direct buy** (the homepage's main money path) + delivery / haul-away / coffee add-on | own pricing, **no fees** | No | **None: stays "invoiced" forever** | **Partial** |
| R4 | Coffee supply orders (direct, guest, storefront) + storefront commissions | tiered; $360/brewer minimum | Repeat purchase, **manual** | Webhook | Functional* |
| R5 | Sales orders / purchase agreements | quote lines | No | Webhook | Functional* |
| R6 | Assistant quote checkout | commerce catalog | No | — | Flag-off |
| R7 | **Location Services weekly** | hourly rate × hours | **Yes: the only working recurring revenue** | Polled invoice balance; outside the financial ledger | Functional* |
| R8 | Placement-provider marketplace | $500 / $850 / $1,300, VC keeps $100 | No | Webhook + Dwolla | **Feed likely starved** since deposit removal (INFERRED) |
| R9 | P2P listing sale | 15% fee | No | Webhook; manual seller payout | Stale |
| R10 | Lead Generator | $9.99/mo | Intended | **Renewal never invoiced; access never expires** | **Broken** |
| R11 | Featured operator | $29.99/mo | Intended | **Checkout returns 503** | **Broken** |
| R12 | Pipeline payments | per item | No | PayPal webhook (fails open) | Redundant |
| R13 | Request-location deposit | — | — | Removed in #814 | — |
| R14 | Financing, website services | none recorded | — | — | Offline / referral only |

**Pricing inconsistency:** the same product class (equipment) costs the buyer **7.9% more** through `machine_listings` than through `smart_cooler_machines`.

**Money-out rails (5):** Dwolla → placement partners; QuickBooks bill fallback → placement partners; Dwolla → manufacturers; QuickBooks bills → storefront commissions; manual admin payouts (P2P sellers, sales commissions). **Three commission ledgers.**

## 2. Primary conversion objective per account type

| Account type | Should be | Today | Clear? |
|---|---|---|---|
| Visitor | **Create an account** (intent captured) | Buy a smart cooler, or hire a locator | No |
| New operator | Financing pre-qual → first machine | ~12 equal tiles | No |
| Established operator | Buy locations in their radius | ~12 equal tiles | No |
| Locator | First submission → first sale | Approval limbo, then two programs | Partially |
| Business (coffee / vending) | First coffee order → standing order; or a service request | Coffee "application" + manual reorder; vending has no signup path at all | No |
| Supplier | Approved listing → first order | URL-only portal | No |

## 3. Where revenue leaks today

1. **Two subscription products are broken** (R10, R11). One gives permanent access for one payment; the other cannot be bought.
2. **Smart-cooler purchases are never marked paid** (R3). Revenue reporting and fulfilment triggers miss the main web revenue path.
3. **Request-location no longer feeds the placement marketplace** (R8). The success page pushes the lead to a different, pay-per-lead product.
4. **Every checkout ends on QuickBooks' hosted invoice page.** No on-site confirmation means no conversion event, no next-step offer and no card-on-file for recurring billing.
5. **Paid lead fields are free through public APIs**, which undercuts R1 directly.
6. **No standing coffee orders.** Recurring revenue depends on customer memory.
7. **The registration funnel loses visitors** (heavy form, login walls, lost intent). Unmeasurable today, structurally likely.
8. **No contextual cross-sell at the highest-intent moments** (§5).
9. **Lead Generator calls Google Places with no per-user quota**, which is a cost leak while access never expires.

## 4. Analytics audit (VERIFIED)

- `src/lib/analytics.ts` pushes events to `window.dataLayer`. **No tag manager, GA4, PostHog, Vercel Analytics or any other consumer is installed.** All 12 calls are on a homepage that never renders.
- **No UTM, gclid or referrer capture.** `profiles` and `sales_leads` have no acquisition-source fields fed from the web.
- `salesAttribution.ts` is **commission credit among reps**, not marketing attribution. The name misleads.
- Server data that exists: the financial ledger (payments, invoices, payment events), commission ledgers, workflow states, `executive-snapshot` (whose code documents a duplicate-account bug that distorts close rates).

| Funnel | Measurable today? |
|---|---|
| Visitor → registration | **No** |
| Registration completion | Partial (ad hoc SQL) |
| Onboarding completion by type | Partial (no step timestamps) |
| Time to first meaningful action | Partial (ad hoc SQL across ~10 tables) |
| Financing conversion | Partial (no outcome, no link to purchase) |
| Equipment purchase conversion | **No** (no views; smart-cooler payments untracked) |
| Location request conversion / fulfilment | Partial (bridge broken) |
| Coffee enrollment | Partial |
| Repeat purchasing | Yes, for coffee (SQL), but identity is fragmented |
| Retention | **No** |
| Revenue per account type | Partial |
| CAC | **No** |
| LTV | **No** |

## 5. Contextual cross-sell plan (no clutter)

Rule: **one offer, at a natural pause, relevant to the action just taken.** Never a global banner. Every slot is tracked (`crosssell_impression` / `_clicked` / `_converted`).

| Trigger | Offer | Slot |
|---|---|---|
| Machine purchase confirmed | "Where will it go? Get a location" (prefilled request) + "Add coffee service" | On-site order confirmation |
| Location purchased / placed | "Need a machine for this location?" with financing | Location detail after purchase |
| Financing pre-qualified | Shopping cart prefilled with the machine they asked about | Pre-qual result page |
| Coffee customer's 3rd order | "Add a smart cooler or micro market at this site" | Order confirmation |
| Locator's first sale paid | "Operate it yourself?" (equipment + financing) | Earnings page, once |
| Lead Generator user | "Done-for-you: hire a locator" | Tool result page |
| Business service request submitted | Coffee program for the same site | Request status page |

Replace the global `FinancingFab` (currently shown to coffee customers, locators and everyone else) with contextual placements.

## 6. Measurement plan

**One `track()` (server + client) writing to an `analytics_events` table**, optionally forwarded to an analytics provider (D10). Money events are emitted **server-side only**. First and last touch (UTM, gclid, referrer, landing page) are kept in a cookie and **copied to the org at signup**.

Common properties: `anonymous_id`, `user_id`, `org_id`, `workspace`, `session_id`, `page_path`, `referrer`, `utm_*`, `gclid`, `device`, `ts`.

| Area | Events |
|---|---|
| Acquisition | `page_viewed`, `cta_clicked{cta_id, location, destination}`, `value_wall_viewed{intent}` |
| Registration | `signup_started{method, intent}`, `signup_completed`, `email_verified`, `intent_selected`, `onboarding_step_completed{workspace, step}`, `onboarding_completed{duration_s}` |
| Equipment | `product_viewed`, `spec_downloaded`, `checkout_started`, `invoice_created`, `payment_succeeded{product_line, amount_cents}`, `order_delivered` |
| Financing | `financing_cta_clicked{source}`, `financing_prequal_submitted{qualified}`, `financing_application_completed`, `financing_outcome_recorded`, `financed_purchase_completed` |
| Locations | `location_request_submitted{channel}`, `location_viewed`, `location_purchased`, `locator_hired`, `location_submission_decided`, `location_placed` |
| Coffee | `coffee_first_order`, `coffee_order_placed{is_reorder, days_since_last}`, `standing_order_created/changed/cancelled` |
| Subscriptions | `subscription_started/renewed/cancelled/expired{product}` |
| Cross-sell | `crosssell_impression/clicked/converted{slot, offer}` |
| Retention | `session_started`, `workspace_opened`, `search_performed` |

**Core funnels:**
1. Acquisition: page → signup started → completed → intent → onboarding completed.
2. Equipment: view → checkout → invoice → paid → delivered.
3. Financing: CTA → pre-qual → application → outcome → financed purchase.
4. Locations: request → published / hired → placed → equipment within 90 days.
5. Coffee: first order → second order ≤ 45 days → standing order.
6. Subscription: started → renewed M1 / M3 → churn.

Revenue per account type, CAC (with ad spend imported) and LTV derive from `payment_succeeded` + first-touch attribution on the org.

---

# 13 — Technical Health

**Checks run (VERIFIED, all local and non-destructive):**
- `pnpm typecheck`: pass.
- `pnpm lint:strict`: pass, but only because 1,798 violations are suppressed.
- `pnpm test`: 107 files / 1,011 tests pass.
- `pnpm preflight` build: pass with placeholder env vars.
- `pnpm audit --prod`: 16 advisories (1 high, 10 moderate, 5 low).

Public pages were also rendered locally for the UX review (see 10).

**Not run:** e2e tests (none exist), accessibility or performance tooling against a data-backed environment (none available), anything touching production.

## 1. Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16.4.2 App Router, React 19.3, TypeScript 5.9, Tailwind 4 |
| Data / auth / files | Supabase (Postgres, Auth, Storage, Realtime) via `@supabase/ssr` + `supabase-js` |
| Hosting | Vercel, 6 Vercel Cron jobs (`vercel.json`) |
| Validation | zod 4, used by only 56 of 276 JSON-body routes |
| Tests / CI | Vitest (unit, mocked Supabase); GitHub Actions: audit, lint, typecheck, test, build; CodeQL; dependency review |
| Integrations | Resend (email), Twilio (SMS), QuickBooks Online (the **only** customer-payment rail), PayPal (sales pipelines only), Dwolla + Plaid (payouts), PandaDoc + an in-house e-sign, OpenAI (assistant, flag-gated), Google Places/Maps/Sheets/Drive/OAuth, Yahoo OAuth, Hearth financing widget, Calendly. Stripe is **schema residue only** |
| Size | 192 pages, 485 API routes, ~159 lib modules, ~203k lines TS/TSX, ~189 tables over 211 migrations |

```mermaid
flowchart LR
  subgraph Browser
    P[168 of 192 pages are 'use client'<br/>fetch /api/*]
  end
  subgraph Vercel
    MW[proxy.ts<br/>getUser + profiles lookup per page request]
    API[485 routes · 7+ auth helpers]
    CRON[6 crons · 2 more unscheduled]
  end
  subgraph Supabase
    PG[(Postgres ~189 tables<br/>RLS in migrations on ~148)]
    AU[Auth]
    ST[Storage · 9 public buckets]
  end
  P --> MW --> API -->|service role in 421 routes| PG
  API --> QB[QuickBooks] & RS[Resend] & DW[Dwolla/Plaid] & PD[PandaDoc] & PP[PayPal] & OA[OpenAI] & GG[Google] & TW[Twilio]
  QB & DW & PD & PP -->|webhooks| API
```

## 2. Findings

### Security hygiene

Detail is in 09. Engineering-relevant items:
- **A credential is committed to git**: `legacy/lead gen yelp api key`. Also `legacy/leads.csv` (500 business contacts). `legacy/` is an unrelated Python scraper.
- **Vulnerable dependencies.** `next 16.4.2` has 7 moderate advisories, fixed in ≥16.4.5; the Next build itself flags it. `dompurify` (high) comes via `jspdf`. CI runs `pnpm audit --audit-level high`, so **the CI quality job should be failing on `main`** (INFERRED).
- No security headers (CSP, HSTS, frame-ancestors).
- No rate limiting or CAPTCHA on login, signup, lead forms, uploads or guest checkout. Login is proxied server-side, so Supabase sees Vercel IPs.
- About 80 staff email addresses and a personal admin allowlist are hard-coded in source.

### Database

| Finding | Evidence | Consequence |
|---|---|---|
| **The schema cannot be rebuilt from migrations** | Core tables (`profiles`, `vending_requests`, `operator_listings`, `matches`, `subscriptions`) exist only in stale `supabase/schema.sql` / `full-setup.sql` | No reliable disaster recovery, no clean staging, no migration CI |
| Mixed migration numbering | 3-digit, letter suffixes (`148b`), 8-digit dates (two files share `20250528`), 14-digit timestamps; no `supabase/config.toml` | Migrations applied by hand (INFERRED); environments can drift |
| A migration was rewritten after shipping | `147_rename_platform_take_to_dollars.sql:5` | Environments may differ |
| **No generated DB types** | `src/lib/types.ts:271-279` types 4 of ~189 tables; the service-role client is untyped | Column and schema errors surface only at runtime, in 421 routes |
| 41 tables without RLS in migrations; 4 PUBLIC `USING (true)` policies | See 09 | P0 |
| Money units mixed | ~43 integer `*_cents` vs ~61 `numeric` dollar columns. Migration 147 exists because of a 100× bug | Recurring unit bugs |
| ~220 FK columns without a leading index (heuristic) | e.g. `coffee_order_items.order_id`, `financing_applications.user_id` | Slow joins and cascades at scale |
| No transactions; hard deletes | Only 3 routes use RPC. `api/admin/dedup-leads/route.ts:44-55` updates 5 tables in a loop without error checks. 68 hard-delete routes, 151 cascading FKs, ~15 `deleted_at` references. **A real data-loss incident**: `docs/recovery/order-108-restore.md` | Partial writes; irrecoverable deletes |
| Unused schema | Stripe columns, about 8 unused tables | Noise |

### Code organization

- **Monoliths:** `admin/page.tsx` is 5,024 lines with 47 fetches. Also `manufacturer/apply` (2,592), `admin/coffee` (2,229), `sales/leads` (2,191), `dashboard/page.tsx` (1,281), `Navbar.tsx` (920).
- **Duplication:**
  - 5 checkout pages and 9 checkout endpoints, each building its own QuickBooks invoice
  - 7+ auth helpers
  - `new Resend(` in 42 files despite `lib/resendClient.ts`
  - 43 inline-HTML email builders
  - 3 brand names in customer email ("Vending Connector", "Vendera", "VendHub")
  - two e-sign systems; more than 7 agreement stores; 5 payout paths; 3 commission ledgers
- **Lint debt is growing:** 1,798 suppressed violations across 578 files, up from 1,621 in August despite the "do not increase" rule in `CONTRIBUTING.md`. 140 are `react-hooks/set-state-in-effect`, which are correctness risks, not style.
- **No route-level loading or error UI:** 0 `loading.tsx`, 1 root `error.tsx`, 0 `not-found.tsx`.

### Reliability and operations

- **No monitoring, alerting, error tracking or uptime checks.** Logging is 356 `console.*` calls. Failed crons, webhooks or emails are invisible.
- 449 places return raw `error.message` to clients.
- Crons:
  - `verification-reminders` fails open without `CRON_SECRET` and uses exact one-hour windows, so missed runs skip reminders and overlapping runs double-send.
  - `inventory-digest` and `workflows/due-soon` are **never scheduled**.
  - There is no locking on the 10-minute coffee sweep.
- Six fire-and-forget `void sendX()` emails with no `after()`/`waitUntil`, so they can be lost when the serverless function freezes.
- PayPal capture has no visible event-ID dedupe.
- 56 of 82 env vars are missing from `.env.example`. `env.ts` validates 3.

### Performance and scalability

- 168 of 192 pages are client components. That means waterfalls, spinner-first loading, large bundles and weak SEO.
- Only 9 route files paginate (`.range`). 81 use hard caps (`.limit(500)`), and 44 select without limits, then aggregate in JavaScript. **Dashboards will silently show wrong numbers past PostgREST's 1,000-row default** (INFERRED).
- About 71 loops with awaited queries (N+1 heuristic).
- 3-4 Supabase round trips per request before business logic (proxy `getUser` + profile lookup, then the route's own).
- **At 10×:** capped lists and totals go wrong; the admin page slows; unindexed joins degrade.
- **At 100k users:** Auth rate limits are hit through the server-side login proxy; hourly whole-table cron scans time out; email exceeds provider limits without a queue; and nobody is alerted.

### Tests and CI

- All tests are unit-level with mocked Supabase. **There are no e2e, integration-against-Postgres or migration tests.**
- `vitest.config.mts` includes only `*.test.ts`, so **three `.test.tsx` files never run** (Navbar, ModeSwitch, FinancingFab).
- Untested money and permission code: `lib/workflows/service.ts` (1,296 lines), Dwolla, PayPal, reconciliation, manufacturer payouts, checkout fees, `permissions.ts`, all marketplace, onboarding and placement routes.
- Strong areas: assistant, commerce, storefront, agreements, coffee pricing, QuickBooks. **Commerce/assistant migration-posture tests** are the pattern to spread.
- The husky pre-push hook runs the full build, which is heavy enough that people will bypass it.

### Accessibility and forms

- Login email and password inputs have no programmatic labels (`LoginClient.tsx:334-352`).
- Repo-wide: 0 `aria-invalid`, 2 `aria-describedby`, 7 live regions. Validation errors aren't announced or tied to fields.
- Client validation is HTML `required` only.

### Documentation and recovery

- **No README.** `CONTRIBUTING.md` covers quality gates only. Good feature docs exist (`workflows.md`, `storefront.md`, `proposal-flow.md`).
- Missing: architecture, data model, roles/permissions, integration runbooks, cron catalogue, on-call and backup/restore.
- **No documented backup or PITR policy.** Recovery depends on Supabase managed backups, whose configuration is unknown.

## 3. Scores (this dimension)

| Area | Score /100 | Confidence |
|---|---|---|
| Technical architecture | 42 | High |
| Performance | 45 | Medium (no live measurements) |
| Scalability | 35 | Medium |
| Reliability | 35 | High |
| Maintainability | 45 | High |
| Unit testing discipline | 60 | High |
| E2E / integration testing | 10 | High |

## 4. Verdict on "rewrite or not"

**Do not rewrite.** The stack is mainstream and appropriate. The domain logic is valuable: coffee pricing, storefronts, commerce, workflows. Newer modules show the team can build well (allowlisted public shapes, posture tests, idempotent webhooks).

The problems are foundational but incremental:
1. A broken trust root (role writes, RLS).
2. No types.
3. An unreproducible schema.
4. Fragmented authorization.
5. No observability.
6. Accumulated duplicate flows.

Each can be fixed in place, in the order given in 14.

---

# 14 — Implementation Roadmap

**Ground rules for every phase:**
- Preserve every existing account, order, invoice, payment, agreement, commission and relationship.
- No rewrite.
- Every schema change is an additive migration first, with backfill and verification. Destructive steps come only after a release cycle of dual-running.
- Every phase ships behind feature flags where it changes UX, so it can be turned off.

**Effort** is in engineer-weeks for one experienced full-stack engineer. These are planning estimates, not commitments.

## Phase order and why it differs from the brief

```mermaid
flowchart LR
  P0[Phase 0<br/>Emergency security<br/>days] --> P1[Phase 1<br/>Foundations + quick wins<br/>3–4 wk]
  P1 --> P2[Phase 2<br/>Public site + registration<br/>3–4 wk]
  P1 --> P3[Phase 3<br/>Account architecture<br/>4–6 wk]
  P2 --> P4
  P3 --> P4[Phase 4<br/>Workspace shells + nav<br/>4–6 wk]
  P4 --> P5[Phase 5<br/>Workspace onboarding<br/>3–4 wk]
  P5 --> P6[Phase 6<br/>Journey + commerce consolidation<br/>6–8 wk]
  P6 --> P7[Phase 7<br/>Automation + revenue<br/>4–6 wk]
  P8[Phase 8 — Testing, migration, rollout<br/>continuous from Phase 1]
```

- **A new Phase 0** exists because SEC-01 through SEC-07 make any other work pointless until they're closed.
- **Phase 1 adds foundations** (types, a rebuildable schema, observability, test harness). Everything after it changes authorization and the schema, so these come first.
- **Testing (the brief's Phase 8) runs continuously** from Phase 1, not at the end.
- Phases 2 and 3 can run in parallel with two engineers.

---

## Phase 0: Emergency security (P0)

| | |
|---|---|
| **Objectives** | Close confirmed critical holes without changing UX |
| **Tasks** | SEC-01 signup role allowlist · SEC-02 drop the PUBLIC `profiles` policy + privileged-column trigger · SEC-03 column allowlist on operator APIs + stop returning payout fields everywhere · SEC-04 QuickBooks OAuth state + admin session · SEC-05 remove `x-user-id` trust · SEC-08 safe redirect helper · SEC-09/10/11 role-change allowlist, admin-only staff creation, delete legacy `/api/auth/signup` · SEC-13 fail-closed webhooks · SEC-18 fail-closed crons · DEP-01 upgrade next/jspdf. **Owner:** revoke the Yelp key (SEC-07); run the read-only SQL checks in 09 §8; D1 legal review |
| **Files** | `src/app/api/auth/signup-email/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/signup/route.ts`, `src/app/api/operators/**`, `src/app/api/quickbooks/oauth/**`, `src/app/api/reviews/route.ts`, `src/app/api/requests/[id]/route.ts`, `src/app/login/LoginClient.tsx`, `src/app/auth/callback/CallbackClient.tsx`, `src/lib/auth.ts`, `src/app/api/sales/users/route.ts`, `src/app/api/webhooks/{paypal,esign}`, `src/lib/pandadoc.ts`, `src/app/api/cron/**`, new migration(s), `package.json` |
| **Dependencies** | None |
| **Effort** | 3–5 days |
| **Business value** | Removes platform-takeover and data-exposure risk |
| **Risks** | Dropping the policy could break a client-side write that relied on it → grep for browser `supabase.from("profiles").update` first and move it server-side |
| **Customer impact** | None visible. Users who set themselves to `locator`/`placement_partner` keep their current role (no retroactive change) until admins review |
| **Testing** | Unit tests for each fix; migration posture test for `profiles`; manual test of signup, login, OAuth, QuickBooks reconnect in preview |
| **Acceptance** | Every SEC item's acceptance criterion in 17 passes; `pnpm audit --audit-level high` clean |
| **Migration** | Additive policy/trigger migration; verify on a preview branch DB; apply to production in the SQL editor with before/after `pg_policies` snapshots |
| **Rollback** | Each fix is an independent commit; the migration has a written down-script that restores the prior policy (do not use it unless something breaks) |

**Claude Code prompt — Phase 0**
```
Read docs/platform-audit/09-ACCESS-CONTROL-AND-DATA-ISOLATION.md and the P0 table in
docs/platform-audit/17-MASTER-ISSUE-REGISTER.md. Implement Phase 0 of
docs/platform-audit/14-IMPLEMENTATION-ROADMAP.md on a new branch, one commit per issue ID
(SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-08, SEC-09, SEC-10, SEC-11, SEC-13, SEC-18, DEP-01).

Constraints:
- Do not change any UX or copy. Do not change roles of existing users.
- SEC-01/SEC-09: introduce src/lib/auth/selfServiceRoles.ts with an explicit allowlist
  (operator, locator, location_manager) and use it in signup-email, auth/me GET auto-create,
  auth/me PATCH, OAuth callback and complete-profile. Never read role from user_metadata.
- SEC-02: write a new migration that drops policy service_role_full_access_profiles and the same
  unscoped pattern on location_agreements, non_circumvention_agreements, time_entries; adds
  owner-scoped SELECT/UPDATE on profiles; adds a BEFORE UPDATE trigger rejecting changes to role,
  locator_status, coffee_*, featured, verified, stripe_*, payout_* unless current_user is
  service_role. Before writing it, grep the browser code for direct supabase writes to these
  tables and move any to API routes. Add a migration-posture test like
  src/lib/commerce/dbPosture.test.ts asserting no PUBLIC FOR ALL USING (true) policy exists.
  Do NOT apply migrations to any live database.
- SEC-03: replace select("*") in src/app/api/operators/** with an explicit public column
  allowlist (model it on src/app/api/machine-listings publicShape.ts). Grep every route that
  selects from profiles and make sure no payout_* or stripe_* column can reach a non-owner.
- SEC-04: store the OAuth state in an httpOnly, SameSite=Lax cookie bound to the admin session
  in the start route; on callback require getAdminUserId, verify state, and refuse to replace an
  existing connection whose realm differs unless an explicit ?confirm_replace=1 came from the
  admin UI.
- SEC-08: add src/lib/safeRedirect.ts (accept only same-origin relative paths starting with a
  single "/", reject "//", "\\", and any scheme) and use it in LoginClient, CallbackClient,
  storeRedirectAfterLogin and SignupClient. Unit-test it.
- SEC-13/SEC-18: fail closed when the secret env var is missing; PandaDoc: HMAC-SHA256 of the raw
  body with crypto.timingSafeEqual; cron secret only via the Authorization header.
- DEP-01: upgrade next to >=16.4.5 and jspdf to a version whose dompurify is >=3.5.0.
- Add tests for every fix (401/403 paths included). Run pnpm check; all must pass.
- Do not print or commit secrets. Do not touch legacy/ (the owner will revoke the key first).
Finish with a summary listing each issue ID, the commit, and the test that proves it.
```

---

## Phase 1: Foundations and quick wins (P0/P1)

| | |
|---|---|
| **Objectives** | Make the codebase safe to change: reproducible schema, typed DB access, observability, real tests, RLS backstop. Ship zero-risk quick wins |
| **Tasks** | **Foundations:** TEC-01 baseline migration from production schema + Supabase CLI config; TEC-02 generated types + typed admin client; SEC-06 RLS deny-by-default on all tables + REVOKE for service-only tables + posture test; OPS-01 error tracking + alerting on cron/webhook/email failures; TEC-05 include `.tsx` tests, Playwright e2e smoke harness against a seeded local Supabase with synthetic fixtures; ANA-01 `track()` + `analytics_events` + first/last-touch capture; SEC-07 delete `legacy/` + history purge (after revocation); TEC-08 lint ratchet. **Quick wins:** REG-04 remove the Employee chip and Sales Rep field; REG-06 fix token-portal allowlist + `noindex`; REG-07 fix the welcome email / CRM lead; ONB-01 locator fixes; ONB-05 stop auto-listing; ONB-06 financing 409; ONB-07 `listUsers` lookup; REV-02 remove the Featured CTAs; REV-01 per D6; TXN-01 block money fields in order PATCH; TXN-02 smart-cooler payment webhook; UX-02 remove the floating button; UX-03 remove placeholder copy and second brand; UX-04 contrast token + form labels + skip link; SEC-12 `assertCanAccess` on sales detail routes; SEC-14/15/16 public API shapes, private buckets, intake upload token |
| **Files** | `supabase/` (new baseline, `config.toml`), `src/lib/supabaseAdmin.ts`, `src/lib/database.types.ts` (generated), `vitest.config.mts`, `e2e/` (new), `src/lib/analytics.ts`, `src/app/layout.tsx`, `src/proxy.ts` (allowlist only), files named in each issue |
| **Dependencies** | Phase 0 |
| **Effort** | 3–4 weeks |
| **Business value** | Every later phase becomes faster and safer; immediate trust and conversion fixes; measurement starts (a baseline before redesign) |
| **Risks** | The RLS backstop can break any browser-side query → inventory browser `supabase.from(...)` usage first, add explicit policies for each; roll out per table group |
| **Customer impact** | Small visible improvements (fixed links, lighter signup role choice, no floating button, readable buttons) |
| **Testing** | Posture tests (RLS, auth coverage of every `route.ts`); e2e smoke for the 5 core journeys; snapshot of key pages |
| **Acceptance** | Fresh DB from migrations has zero diff to production schema; build fails on an unknown column; every table passes the RLS posture test; alerts fire on a forced failure; quick-win acceptance criteria in 17 pass |
| **Migration** | Baseline is generated, not hand-written; existing migration files are archived, not deleted; RLS enabled per table group with a verification query |
| **Rollback** | RLS per table group can be reverted by migration; quick wins are independent commits/flags |

**Claude Code prompt — Phase 1**
```
Read docs/platform-audit/13-TECHNICAL-HEALTH.md, 15-TESTING-AND-ACCEPTANCE-CRITERIA.md and the
Phase 1 section of 14-IMPLEMENTATION-ROADMAP.md. Phase 0 is merged. Work on a new branch in
small PRs, in this order:

1. Test harness: change vitest include to src/**/*.test.{ts,tsx} and fix any failures; add a
   Playwright e2e project (e2e/) that runs against a local Supabase started with the Supabase CLI,
   seeded ONLY with synthetic fixtures (e2e/fixtures/*.sql: one user per account type, sample
   listings/orders). Never point tests at a remote project. Add an auth-coverage test that parses
   every src/app/api/**/route.ts and fails unless it calls an approved auth helper or is listed in
   src/lib/publicApi.ts with a one-line justification.
2. Schema: add supabase/config.toml and a baseline migration. I (the owner) will provide a
   schema-only dump from production in supabase/baseline/prod_schema.sql; if it's not present,
   stop and ask. Move existing migrations to supabase/migrations_archive/ untouched. Prove a fresh
   local DB from migrations matches the dump (supabase db diff).
3. Types: generate src/lib/database.types.ts, type supabaseAdmin and the browser client, and fix
   resulting type errors without changing behavior (open questions → TODO list in the PR body).
4. RLS backstop: migration enabling RLS on every public table lacking it, REVOKE ALL FROM anon,
   authenticated on service-role-only tables, explicit policies for any table the browser client
   reads (grep first). Add a posture test asserting every table has RLS and no PUBLIC USING(true).
5. Observability: add error tracking (ask me which provider before installing), wrap crons,
   webhooks and email sends so failures are reported; replace `void sendX()` with after().
6. Analytics: implement track() (server + client) writing to a new analytics_events table and
   first/last-touch cookie capture copied to the profile at signup, per 12-REVENUE-AND-CONVERSION.md §6.
   Instrument signup_started/completed, email_verified, checkout_started, payment_succeeded.
7. Quick wins, one commit each, IDs from 17-MASTER-ISSUE-REGISTER.md: REG-04, REG-06, REG-07,
   ONB-01, ONB-05, ONB-06, ONB-07, REV-02, TXN-01, TXN-02, UX-02, UX-03, UX-04, SEC-12, SEC-14,
   SEC-15, SEC-16, TEC-08. REV-01 per decision D6 in 16-DECISIONS-REQUIRED.md (ask if D6 is undecided).
Do not delete legacy/ until I confirm the key is revoked. Do not apply migrations to production.
pnpm check and the e2e smoke suite must pass on every PR.
```

---

## Phase 2: Public website and registration (P1)

| | |
|---|---|
| **Objectives** | Make account creation the primary conversion; open the advertising; preserve intent |
| **Tasks** | REG-01 new homepage with "What brings you here?" (6 intents → 6 public landing pages); REG-02 ungate marketing pages and add **public teaser** pages for locations, operators, routes per D2; REG-03 5-field Step 1 + intent Step 2 + progress; remove the global address gate (replace with per-action requirements); REG-05 server-stored `return_to` + `intent`, unified param, verification link signs in; value-wall component used by every gated CTA with context ("Sign in to see 43 locations near you"); REG-08 canonicals, sitemap, titles, Product schema, `noindex` on token pages; REG-09 guest checkouts create claimable provisional accounts; UX-01 one "Get locations" and one "Get vending" flow; D13 brand pass; D19/D20 visibility rules |
| **Files** | `src/app/page.tsx`, `src/app/HomePageClient.tsx` (replace), new `src/app/(marketing)/*` route group, `src/proxy.ts` (allowlist + remove contact gate), `src/app/signup/*`, `src/app/login/*`, `src/app/verify-email/*`, `src/lib/emailVerification.ts`, `src/app/auth/callback/*`, `src/app/layout.tsx`, `src/app/sitemap.ts`, `src/app/components/Navbar.tsx` (public variant), `Footer.tsx`, `src/app/request-location`, `src/app/locators` |
| **Dependencies** | Phase 1 (analytics baseline, SEC-14 public shapes, e2e harness); D2, D13, D19, D20 |
| **Effort** | 3–4 weeks |
| **Business value** | Acquisition + SEO + registration conversion |
| **Risks** | Removing the address gate could expose flows that assumed an address → add requirement checks at each such action first (checkout, location request, listing publish) |
| **Customer impact** | Existing users: lighter login, no forced address page. New visitors: entirely new front door |
| **Testing** | E2E: each of the 6 intents from homepage → signup → verify → lands on the intended page; SEO checks (canonical, sitemap 200s); Lighthouse/axe on public pages |
| **Acceptance** | Step 1 ≤ 5 inputs; every public link 200; intent preserved in e2e for email + Google; no placeholder or off-brand copy; axe 0 serious |
| **Migration** | None destructive; profile completeness fields kept, just not forced |
| **Rollback** | Homepage and new signup behind flags; old signup retained for one release |

**Claude Code prompt — Phase 2**
```
Read docs/platform-audit/02-PUBLIC-ACCESS-AND-REGISTRATION.md, 06-RECOMMENDED-USER-JOURNEYS.md
§2, 07-DASHBOARD-AND-NAVIGATION-DESIGN.md §3, 10-PRODUCT-SIMPLICITY-REVIEW.md, and decisions
D2, D13, D19, D20 in 16-DECISIONS-REQUIRED.md (stop and ask if any is undecided). Phases 0–1 are
merged. Implement Phase 2 behind the flags marketing.newHome and auth.newSignup:

- New homepage (platform story + "What brings you here?" 6-card picker) and six public landing
  pages under a (marketing) route group, each with ONE CTA linking to /signup?intent=<x>&return_to=<path>.
  Keep /smart-coolers as a product page. Only real, sourced numbers (ask me for them; otherwise omit).
- Public teaser pages for locations, operators and routes using the allowlisted public API shapes
  from Phase 1; gated CTAs open a shared <ValueWall intent=… returnTo=…> component.
- Signup Step 1 = first name, last name, email, password, Continue with Google/Microsoft. Step 2 =
  intent picker (pre-selected from ?intent). Store intent + return_to server-side
  (pending_signups table keyed by user id) so it survives OAuth and email verification. Make the
  verification link create a session and continue to return_to via src/lib/safeRedirect.ts.
  Unify `next` and `redirect` into return_to everywhere.
- Remove the proxy contact-on-file gate; add explicit requirement checks (address/phone) only at
  checkout, location request, listing publish, financing. Grep for every place that assumes a
  complete address and handle it.
- SEO: per-page canonicals, sitemap of public 200 URLs only, fix doubled titles, Product JSON-LD
  on equipment pages, noindex on token portals.
- Guest checkouts create a provisional account with the org kind implied by the purchase and
  send a claim link; no buyer defaults to role operator.
- Track every CTA and funnel step with track().
Write Playwright tests for all six intents (email and Google stub) proving the user lands on
return_to after verification. pnpm check + e2e must pass. Do not modify account data.
```

---

## Phase 3: Account architecture and permissions (P1)

| | |
|---|---|
| **Objectives** | Replace the overloaded `role` with identity + organizations + memberships + enrollments + entitlements + staff roles; one authorization layer |
| **Tasks** | ACC-01 tables `organizations`, `org_members`, `org_relationships`, `program_enrollments`, `entitlements` (extend `account_entitlements`), `staff_roles`, `audit_log`; backfill from current data (03 §9 mapping); `getActor()` + `can()`; migrate the ~142 role checks and 7+ helpers behind them, keeping `profiles.role` as a read-only derived field during transition; ACC-02 locator unification; ACC-03 business org kind; delete ADMIN_EMAILS after backfill; D12 dual control on payouts; D8 decision |
| **Files** | New migrations; `src/lib/auth/actor.ts`, `src/lib/auth/policy.ts`; every auth helper in `src/lib/*Auth.ts`, `src/lib/workflows/permissions.ts`, `src/lib/storefrontAuthContext.ts`, `src/lib/marketplaceTeam.ts`; ~80 files with role checks |
| **Dependencies** | Phase 1 (types, posture tests, e2e); D4, D14 |
| **Effort** | 4–6 weeks |
| **Business value** | Unblocks segmentation, multi-role, delegated access, staff departments |
| **Risks** | Highest-risk phase: authorization regressions → dual-run `getActor` decisions against legacy checks in shadow mode, logging mismatches for a week before switching |
| **Customer impact** | None visible if done right |
| **Testing** | Permission matrix tests generated from 04 (every role × action × scope); shadow-mode mismatch log must be empty for 7 days |
| **Acceptance** | All authorization flows through `can()`; auth-coverage test passes; backfill verification queries reconcile 100% of profiles; no `role ===` outside the policy module |
| **Migration** | Additive tables → backfill → shadow mode → switch → (next release) drop old columns |
| **Rollback** | A flag switches decisions back to the legacy helpers during shadow/switch weeks |

**Claude Code prompt — Phase 3**
```
Read docs/platform-audit/03-ACCOUNT-TYPE-INVENTORY.md, 04-ROLE-AND-PERMISSIONS-MATRIX.md,
09-ACCESS-CONTROL-AND-DATA-ISOLATION.md §7, and decisions D4, D12, D14. Phases 0–2 are merged.

1. Write additive migrations for organizations(kind), org_members(role), org_relationships,
   program_enrollments(program, status, reason, reviewed_by…), entitlements (extend
   account_entitlements with org_id and keys), staff_roles(role, market_id), audit_log.
2. Write an idempotent backfill script following the mapping table in 03 §9 and 04 §3. It must
   produce a reconciliation report (counts per old role → new structure, unmapped rows). Run it
   only against the local synthetic DB; for production produce the SQL and a dry-run report for me
   to review. Do not run against production.
3. Implement src/lib/auth/actor.ts (getActor: profile, staffRoles, activeOrg resolved server-side
   from a validated cookie + membership check, orgRole, entitlements) and src/lib/auth/policy.ts
   (can(actor, action, resource) implementing the target matrices in 04 §4–§5, list and detail
   scoping identical).
4. Shadow mode: in every existing auth helper, also compute the new decision and log mismatches
   (no PII) behind flag auth.shadow. Then migrate call sites helper by helper; delete each legacy
   helper once its call sites are gone. Replace ADMIN_EMAILS with staff_roles after backfill.
5. Generate permission tests from 04 for every staff role and workspace role × action × scope.
6. Add dual control for payout release and refunds above a configurable threshold (D12).
Keep profiles.role readable (derived) until the switch release; do not drop columns in this phase.
pnpm check + e2e must pass in each PR. Summarize mismatches found in shadow mode.
```

---

## Phase 4: Workspace shells, dashboards, navigation (P1)

| | |
|---|---|
| **Objectives** | Each account type gets its own focused application |
| **Tasks** | NAV-01 app shell with workspace switcher; route groups `/op`, `/loc`, `/biz`, `/sup`, `/staff` with server-side layout guards; NAV-02 per-workspace homes (next step + status cards + activity) built from shared cards; operator new/established modes; ADM-01 staff console (review queue first, then department sections), splitting `admin/page.tsx` section by section; ADM-02 CRM grouping; UX-05 design tokens and one light app theme; UX-06 copy and glossary pass; redirects from old URLs; D11 member spend limits |
| **Files** | `src/app/(app)/{op,loc,biz,sup,staff}/**`, `src/app/components/Navbar.tsx` → `AppShell`, `src/app/dashboard/page.tsx` (retire), `src/app/admin/page.tsx` (split), `src/app/sales/layout.tsx`, `globals.css` |
| **Dependencies** | Phase 3; Phase 2 (public nav) |
| **Effort** | 4–6 weeks |
| **Business value** | Activation, retention, staff efficiency |
| **Risks** | Broken bookmarks → permanent redirects map; staff retraining |
| **Customer impact** | High and positive; announce with a short "what's new" |
| **Testing** | E2E per workspace: login lands in the right home; nav shows only the workspace's items; switching cannot reach another org's data |
| **Acceptance** | ≤ 7 sidebar items per workspace; staff never land on customer pages; every old URL redirects; axe clean |
| **Migration** | None destructive |
| **Rollback** | Shell behind flag `app.workspaces`; old dashboard kept for one release |

**Claude Code prompt — Phase 4**
```
Read docs/platform-audit/07-DASHBOARD-AND-NAVIGATION-DESIGN.md and 10-PRODUCT-SIMPLICITY-REVIEW.md.
Phases 0–3 are merged (getActor/can, organizations exist). Behind flag app.workspaces:
- Build AppShell (header with workspace switcher listing only the actor's memberships + "Add a
  workspace", sidebar ≤7 items per workspace, notifications, profile menu). Active org lives in a
  validated cookie; every server layout re-checks membership via getActor and 404s otherwise.
- Create route groups (app)/op, (app)/loc, (app)/biz, (app)/sup, (app)/staff with server layout
  guards. Move existing pages into the right group without changing their logic; add permanent
  redirects from every old path (generate the map and include it in the PR).
- Per-workspace homes: NextStepCard (server-computed), 3–4 StatusCards, RecentActivity, built
  from shared components. Operator home switches layout on org.stage (new|established).
- Staff console: build the Review queue first (pending enrollments, countersignatures, financing),
  then split src/app/admin/page.tsx one section at a time into /staff/<section> pages. Group the
  CRM sidebar (Sell / Team / Hiring / Settings) and fix sales_manager levels.
- Design tokens: one AA-compliant primary green, light app theme; add a lint rule rejecting raw
  green-*/emerald-* classes in app routes. Apply the glossary in 07 §2 (principle 6).
E2E: each synthetic user lands in the correct home, sees only its nav, and cannot access another
org's records by URL. pnpm check + e2e must pass.
```

---

## Phase 5: Workspace-specific onboarding (P1)

| | |
|---|---|
| **Objectives** | The shortest path to first value per workspace; progressive profiling; reliable approvals |
| **Tasks** | Step-3 questions per workspace (08 §3); onboarding checklist component; unified enrollment engine + notification matrix + review SLA (08 §5); lifecycle reminder engine (ONB-02); "Add a workspace" flow; ONB-03 supplier; ONB-04 storefront request-access + prefilled invites + confirm-before-link (D18); D5 locator verification; D16 coffee agreement inline; contractor/payroll prefill; magic-link staff invites (SEC-19) |
| **Dependencies** | Phase 4 |
| **Effort** | 3–4 weeks |
| **Business value** | Activation and approval throughput |
| **Testing** | E2E per workspace to first meaningful action; reminder scheduler tests (idempotency, locking) |
| **Acceptance** | Time to first meaningful action measurable per workspace; no field asked twice across a journey; every enrollment transition emails with reason |
| **Migration** | Backfill enrollments from legacy status columns (Phase 3 tables) |
| **Rollback** | Per-workspace flags |

**Claude Code prompt — Phase 5**
```
Read docs/platform-audit/08-ONBOARDING-REDESIGN.md, 06-RECOMMENDED-USER-JOURNEYS.md §3–§4 and
decisions D5, D16, D18. Phases 0–4 are merged. Implement:
- Step-3 question screens per workspace and an OnboardingChecklist driven by server-computed
  requirements (the same function the server uses to enforce them).
- Enrollment engine on program_enrollments with statuses draft|submitted|changes_requested|
  approved|rejected|suspended, reason, field-level comments, staff review-queue integration, and
  the notification matrix in 08 §5 (one templated email per transition, one brand).
- lifecycle_reminders table + one idempotent cron (due_at <= now() and not sent, row lock,
  per-user rate limit) replacing exact-window logic; migrate verification, invite-expiry,
  abandoned-draft and coffee reorder reminders to it; schedule the workflow due-soon job.
- "Add a workspace" from the profile menu (creates org + membership + enrollment; never a new account).
- Storefront: request-access for walk-ins, prefilled invite signup without re-verification,
  confirm before linking an existing account.
- Staff invites by magic link; remove plaintext credential emails.
- Prefill everywhere from existing data; add a test asserting no field is collected twice in each journey.
pnpm check + e2e (one test per workspace to first meaningful action) must pass.
```

---

## Phase 6: Customer journey and commerce consolidation (P2)

| | |
|---|---|
| **Objectives** | One catalog, one checkout, one agreement engine, one ledger direction; contextual cross-sell |
| **Tasks** | REV-04/05 unified catalog (smart coolers + brands + machine listings) and checkout service with on-site confirmation per D3; REV-03 + D4 location model consolidation; REV-06 standing coffee orders; cross-sell slots (12 §5); FUT-03 remove Pipelines/PayPal/PandaDoc after migrating open items; FUT-04 agreement engine; TEC-03 pagination/aggregation/indexes; TEC-06 error mapping |
| **Dependencies** | Phases 3–5; D3, D4 |
| **Effort** | 6–8 weeks |
| **Business value** | Conversion, AOV, recurring revenue, lower maintenance |
| **Risks** | Payment-path regressions → run old and new checkouts side by side per product line; reconcile against QuickBooks daily |
| **Testing** | E2E purchase per product line (QuickBooks sandbox only); reconciliation tests |
| **Acceptance** | One checkout service; same product = same price everywhere; every paid invoice reflected in the ledger; standing orders work |
| **Migration** | Catalog merge with ID mapping table; agreements migrated with signature provenance preserved |
| **Rollback** | Per-product-line routing flag |

**Claude Code prompt — Phase 6**
```
Read docs/platform-audit/12-REVENUE-AND-CONVERSION.md, 11-FIRST-PRINCIPLES-REVIEW.md and
decisions D3, D4. Phases 0–5 are merged. Use the QuickBooks SANDBOX only; never call production
payment APIs. Implement in this order, each behind a per-product-line flag:
1. Unified equipment catalog: a products table (with source: smart_cooler|brand|manufacturer
   listing) plus an id-mapping table; migrate data with a reconciliation report; one fee policy per D3.
2. CheckoutService with product-line adapters (equipment, coffee, location services, leads),
   one QuickBooks invoice builder, webhook-driven payment confirmation into the ledger for every
   line, and an on-site confirmation page with one tracked contextual cross-sell slot (12 §5).
   Route each product line to it one at a time; keep the old route until reconciliation is clean.
3. Locations: implement the D4 model; publish request-location intakes to the marketplace on intake.
4. Coffee standing orders (frequency, next date, skip/pause) generating orders via the reminder engine.
5. Migrate open pipeline items to deals → orders, then remove Pipelines, PayPal and PandaDoc code.
6. One agreement engine; migrate existing signatures preserving signer, timestamp, IP and document hash.
7. Pagination + DB-side aggregation for every staff list/dashboard; add FK indexes flagged in 13.
pnpm check + e2e purchase tests per product line must pass.
```

---

## Phase 7: Automation and revenue optimization (P2/P3)

| | |
|---|---|
| **Objectives** | Compounding growth with little manual work |
| **Tasks** | Funnel dashboards from `analytics_events`; ad-spend import for CAC; LTV by workspace; recommendation rules (location matches, reorder prediction); FUT-07 seats and multi-site; FUT-01 payroll removal (D9); FUT-05 single payout rail + unified ledger; SEC-17 rate limiting at scale; TEC-07 cents migration; win-back and inactivity emails |
| **Dependencies** | Phase 6; ANA-01 data accumulating since Phase 1 |
| **Effort** | 4–6 weeks, then ongoing |
| **Acceptance** | Every core funnel in 12 §6 reported weekly; payouts on one rail; payroll data removed from the platform DB |
| **Rollback** | Feature flags; payout rail switch per payee cohort |

**Claude Code prompt — Phase 7**
```
Read docs/platform-audit/12-REVENUE-AND-CONVERSION.md §5–§6 and decision D9. Phases 0–6 are merged.
- Build staff funnel dashboards from analytics_events for the six core funnels, plus revenue per
  workspace from payment_succeeded and first-touch attribution; add a CSV import for ad spend to
  compute CAC; compute LTV cohorts by workspace.
- Rules-based recommendations: location matches for operators (radius, machine types), reorder
  predictions for coffee (median interval), surfaced as NextStepCard items; track impressions/clicks.
- Org seats and multi-site assignment with per-member spend limits (D11).
- Payout consolidation to Dwolla with a unified ledger; migrate QuickBooks-bill payouts cohort by cohort.
- If D9 = move out: export payroll data for the chosen provider (encrypted, to the owner only),
  then remove payroll routes, tables and env vars in a final migration after owner confirmation.
- Integer-cents migration for remaining numeric dollar columns with dual-write and verification.
pnpm check + e2e must pass. Never touch production data without an owner-approved runbook.
```

---

## Phase 8: Testing, migration and rollout (continuous)

Runs alongside every phase. Details in **15**.
- Synthetic-fixture e2e suite grows each phase.
- Shadow modes for authorization and checkout.
- Feature flags for every UX change, rolled out internal → 10% → 100%.
- Weekly reconciliation (payments vs QuickBooks, orgs vs profiles).
- A written rollback for every migration.
- A "what's new" note to customers at Phase 2 and Phase 4.

**Claude Code prompt — Phase 8 (run at the end of each phase)**
```
Read docs/platform-audit/15-TESTING-AND-ACCEPTANCE-CRITERIA.md. For the phase just completed:
verify every acceptance criterion listed for it in 14-IMPLEMENTATION-ROADMAP.md and the related
issue IDs in 17-MASTER-ISSUE-REGISTER.md, running pnpm check, the e2e suite and the posture
tests. Produce docs/platform-audit/phase-<n>-signoff.md listing each criterion as PASS/FAIL with
evidence (test name, command output excerpt), any regressions, the rollout plan (flag stages),
and the rollback steps. Do not change application code in this task except to add missing tests.
```

## Total

Roughly **27–38 engineer-weeks** across Phases 0–7: about 6–9 months for one engineer, or 3–5 months for two working Phases 2/3 and later streams in parallel. **Phase 0 should start immediately.**

---

# 15 — Testing and Acceptance Criteria

## 1. Test strategy

| Layer | Today | Target | Tooling |
|---|---|---|---|
| Unit | 107 files / 1,011 tests, mocked Supabase; 3 `.tsx` files never run | Keep; include `.tsx`; add authz, payouts, reconciliation, workflows service | Vitest |
| **Posture** (static/DB) | Commerce, assistant and business-plan modules only | Every table: RLS on, no PUBLIC `USING(true)`; every `route.ts`: approved auth helper or listed in `publicApi.ts`; no `role ===` outside the policy module; no raw `error.message` responses | Vitest + SQL against local DB |
| Permission matrix | ~5 files assert 401/403 | Generated from 04: every staff role and workspace role × action × scope, for list **and** detail routes | Vitest against local Supabase |
| Integration | None | Route handlers against a local Supabase with synthetic fixtures | Supabase CLI + Vitest |
| **E2E** | None | Core journeys (§3) on desktop + mobile viewports | Playwright, `--trace off` by default |
| Accessibility | None | axe on every public page and each workspace home; 0 serious/critical | `@axe-core/playwright` |
| Performance | None | Lighthouse budgets on public pages (LCP, CLS, JS size) | Lighthouse CI |
| Payments | None | QuickBooks **sandbox** only: invoice → webhook → ledger, per product line | Playwright + sandbox |
| Migration | None | Fresh DB from migrations == production schema (diff); backfill reconciliation reports | Supabase CLI |

**Safety rules for all tests:**
- Synthetic data only.
- Local or sandbox services only.
- No real emails: Resend is stubbed or uses a test key with a sink domain.
- No production URLs or keys in CI.
- Webhook tests use fixture signatures.

## 2. Synthetic fixture set

One user per account type: new operator, established operator, locator (pending / approved / rejected), business (coffee customer), storefront owner + storefront customer, supplier (draft / submitted / approved), and each staff role (sales, sales_manager, market_leader, director_of_sales, finance, ops, support, admin).

Plus sample records: listings, requests, orders, invoices, payouts, agreements across two organizations of each kind, for isolation tests.

## 3. Core e2e journeys (must stay green from Phase 2 on)

| # | Journey | Pass condition |
|---|---|---|
| J1 | Visitor → "View available locations" teaser → value wall → signup (email) → verify → **lands on the same locations page** | URL equals return_to; `signup_completed` and `email_verified` events recorded |
| J2 | Same as J1 with Google (stubbed) | Same |
| J3 | New operator → launch plan → financing pre-qual → equipment checkout (sandbox) → confirmation → cross-sell slot shown | Invoice in sandbox; ledger row after webhook fixture; `crosssell_impression` |
| J4 | Locator → browse operator requests → start submission → agreement → submit → staff approves → payout setup requested | Enrollment transitions + emails to the sink |
| J5 | Business → coffee first order → standing order created → reorder reminder scheduled | Order + reminder rows |
| J6 | Storefront customer invite → signup (no re-verification) → order from the operator's page | Customer bound via org relationship |
| J7 | Supplier → application with draft listing → changes requested (reason visible) → resubmit → approved | Reason rendered; emails sent |
| J8 | Isolation: user of org A tries org B's records via URL, API and workspace switch | 404/403 everywhere |
| J9 | Sales rep A tries rep B's order detail and process endpoint | 403 |
| J10 | Anonymous user hits every public API | Responses match the teaser schemas exactly (snapshot) |

## 4. Acceptance criteria by objective

### Registration
- Step 1 has ≤ 5 inputs. No phone or address before an action requires it.
- Intent is preserved for email and OAuth signups in J1 and J2.
- Every public navigation and footer link returns 200 to an anonymous user.
- No placeholder copy and no off-brand names on public pages.
- Sitemap contains only 200 URLs; canonicals are self-referencing.

### Segmentation
- Each workspace shows ≤ 7 sidebar items. No item from another workspace appears.
- A user with two memberships sees exactly two workspaces in the switcher.
- Staff never land on a customer home.

### Onboarding
- Every enrollment transition sends exactly one email and shows the reason in-app.
- No field is collected twice within a journey (automated check).
- Reminders fire once per rule, even if the cron runs twice (idempotency test).

### Access control
- All posture tests pass.
- The permission-matrix suite passes for list and detail routes.
- Shadow-mode mismatch log is empty for 7 consecutive days before switching (Phase 3).
- Privileged columns can't be changed except by the service role (DB test).

### Revenue
- Every paid invoice in the sandbox is reflected in the ledger within one webhook cycle, for every product line.
- The same product shows the same price on every path.
- Every core funnel in 12 §6 can be queried end to end from `analytics_events`.

### Reliability
- A forced failure in a cron, a webhook and an email send each produces an alert.
- No API returns a raw database error message (posture test).

## 5. Rollout and verification per release

1. Preview deployment with a preview database seeded from fixtures. The full suite runs in CI.
2. Internal flag stage (staff accounts only) for 2–3 days, watching error tracking and the shadow logs.
3. 10% of new signups (UX flags), then 100%.
4. Weekly reconciliation: payments vs QuickBooks; orgs and memberships vs profiles; enrollments vs legacy statuses.
5. A written rollback note for every migration, and a sign-off document per phase (14, Phase 8 prompt).

---

# 16 — Decisions Required

These are business decisions the code cannot answer. Each has a recommendation; the decision is yours. The four that block Phase 0–2 are marked **⚑**.

| # | Decision | Options | Recommendation | Why it matters | Blocks |
|---|---|---|---|---|---|
| **D1 ⚑** | Operators' bank details were publicly retrievable (SEC-03). Do we need to notify anyone? | Legal review → notify / no notice | **Get legal advice this week.** Check access logs if Vercel or Supabase retain them | Possible statutory obligations; trust | Nothing technical, but time-sensitive |
| **D2 ⚑** | Public access model | (a) Gate almost everything · (b) Public marketing + **public teasers**, gate details/actions · (c) Mostly open | **(b)** | SEO and acquisition vs value protection (02 §9) | Phase 2 |
| **D3** | Equipment fee policy | 5% broker + 2.9% processing on all equipment · no fees anywhere · fees only on third-party (manufacturer) listings | **Fees only on third-party listings**, shown as one all-in price | Today the same product class costs 7.9% more on one path | Catalog consolidation (Phase 6) |
| **D4 ⚑** | Which location-acquisition models to keep (today 5+) | Pay-per-lead · P2P listings · placement contracts marketplace · weekly Location Services · VC concierge (request-location) | Keep **two**: (1) a **location marketplace** (merging pay-per-lead, P2P and placement contracts into one listing type, with locators as sellers) and (2) **Location Services** (done-for-you, recurring). Retire routes-for-sale as a separate system | Five overlapping models confuse locators and operators and starve each other's supply | Locator workspace (Phase 4–5) |
| D5 | Locator verification | Email only · ID + W-9 at approval · ID at first payout | **Browse immediately; agreement before first submission; W-9 + ID at first payout** | Balances fraud risk against activation | Locator onboarding |
| D6 | Lead Generator ($9.99/mo, billing broken) | Fix billing · free metered lead magnet · remove | **Free, metered (e.g. 25 searches/month) lead magnet** for registered operators; upsell Location Services | One-time payment currently buys permanent access; Places costs unmetered | Phase 1 quick fix |
| D7 | Featured operator ($29.99/mo, checkout broken) | Rebuild on QuickBooks recurring · drop | **Drop now**; revisit once the directory is public and has traffic | No value without directory traffic | Phase 1 quick fix |
| D8 | AI assistant / business plans / commerce quotes (flag-off) | Launch · keep dormant · archive | **Decide within Phase 3**: launch only inside the new-operator launch plan; otherwise archive | ~100 files of maintenance for zero users | Phase 3 |
| D9 | Payroll / HR / time clock inside the platform | Keep · move to a payroll provider | **Move out** | Most sensitive data on the platform; not core | Phase 7 |
| D10 | Analytics destination | Own events table only · plus PostHog · plus GA4 | **Own events table + PostHog** (funnels, retention; self-hostable). GA4 only if paid ads need it | Measurement plan (12 §6) | Phase 1 |
| D11 | Operator/business member purchasing | No limits · per-member spend limit · approval above threshold | **Per-member spend limit set by the owner** | Delegated purchasing for coffee and supplies | Phase 4 |
| D12 | Payout / refund dual control | Single admin · second approver above $X | **Second approver above a threshold you set** | Fraud and error protection | Phase 3 |
| D13 | Brand in customer-facing copy | Vending Connector · Apex AI Vending · Vendera · VendHub appear today | **Vending Connector everywhere**; the operating legal entity named once in footer/legal | Trust and recognition | Phase 2 |
| D14 | Workspace set | Your 8-workspace proposal · **5 customer workspaces + Staff console** (06 §1) | **5 + Staff**: Operator (new/established modes), Locator, Business (coffee + vending), Supplier, Staff | Less to build and maintain; preserves the coffee → vending cross-sell | Phase 3–4 |
| D15 | Lender / financing-partner workspace | Now · when a lender integration exists | **Later** | No lender API today | — |
| D16 | Coffee application & agreement | Keep the application · remove it and enforce the agreement at first order | **Remove the application**; enforce the agreement before the first brewer order | The application auto-approves, so it adds friction without value | Phase 1–2 |
| D17 | Social login providers | Google + Microsoft + Yahoo · Google + Microsoft | **Drop Yahoo** | Extra attack surface (unsigned state), low use | Phase 1 |
| D18 | Storefront customer enrollment | Invite-only · allow "request access" | **Allow request access**, approved by the operator | Lets operators acquire customers from their own page | Phase 5 |
| D19 | Locator public profiles (names, headshots, hourly rates on `/locators`) | Public · registered only | **Public only with each locator's explicit consent**; otherwise show "matched specialist" | Privacy and poaching risk | Phase 2 |
| D20 | Coffee wholesale pricing visibility | Public · registered · approved business only | **Registered** (list prices public on marketing pages; tier pricing after signup) | Lead capture vs transparency | Phase 2 |

---

# 17 — Master Issue Register

**Key.**
- **Severity:** Critical / High / Medium / Low.
- **Priority:** P0 = critical security, privacy or transaction integrity · P1 = registration, segmentation, onboarding and core journeys · P2 = conversion, usability, efficiency · P3 = automation and future.
- **Effort** (one experienced engineer): S ≤ 1 day · M 2–5 days · L 1–3 weeks · XL > 3 weeks.
- **Verification:** ✔ = re-verified by the lead auditor · ✓ = verified in source by a reviewer · ? = needs live/production check.

Affected account types: **All**, **Op** (operator), **Loc** (locator), **Biz** (business / location host / coffee customer), **SF** (storefront owner/customer), **Sup** (supplier/manufacturer), **Staff**, **Anon**.

## P0: Security, privacy, transaction integrity

| ID | Category | Description | Evidence | Affected | Business impact | Customer impact | Sev | Solution | Effort | Deps | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|---|---|
| SEC-01 ✔ | Access control | Self-signup can set any role incl. `admin` | `src/app/api/auth/signup-email/route.ts:19,99-115`; `180_profiles_role_customer.sql:22-29` | All | Total platform compromise | All data exposed | Critical | Server allowlist of self-selectable personas; never trust client role | S | — | POST with `role:"admin"` creates an operator; test added |
| SEC-02 ✔ ? | Access control / RLS | `profiles` policy `FOR ALL USING (true)` with no `TO` clause → applies to PUBLIC | `072_profiles_admin_access.sql:8-11` (never dropped) | All | Total compromise if live | Anyone can edit anyone | Critical | Drop policy; owner-scoped policies; trigger blocking privileged-column writes except service role | S | Live check | `pg_policies` shows no PUBLIC FOR ALL on `profiles`; anon update fails in test |
| SEC-03 ✔ | Privacy | Public API returns operators' bank routing/account numbers | `src/app/api/operators/[id]/route.ts:11-40`; `src/app/api/operators/route.ts:58-84`; `079_seller_payout_info.sql` | Op, Anon | Legal/notification exposure; trust | Financial PII leaked | Critical | Column allowlist now; move bank data to processor/tokenized store; purge raw numbers | S (hotfix) / M (move) | — | Anonymous response contains only allowlisted fields; no raw account numbers stored |
| SEC-04 ✔ | Integration integrity | QuickBooks OAuth callback unauthenticated, `state` never verified; replaces the connection | `src/app/api/quickbooks/oauth/route.ts:12-15`; `.../callback/route.ts:38-40` | Staff | Invoices/payments routed to a foreign company | Payments misdirected | Critical | Session-bound state cookie; admin session required; realm pin | S | — | Callback without matching state + admin session is rejected; test |
| SEC-05 ✔ | Access control | Identity from client header `x-user-id` | `src/app/api/reviews/route.ts:23`; `src/app/api/requests/[id]/route.ts:102,142` | Op, Biz | Fake reviews; data tampering | Requests edited/deleted by others | High | Use `getUserIdFromRequest` | S | — | Header ignored; unauthenticated PATCH/DELETE → 401 |
| SEC-06 ? | RLS | 41 tables without RLS in migrations; 3 more with PUBLIC `USING(true)` (`time_entries`, `location_agreements`, `non_circumvention_agreements`) | Migration scan; `063:27-30`, `053:35`, `077:34` | All, Staff | Employee/candidate PII, payments, bearer tokens exposed if live | — | Critical (if live) | Enable RLS deny-by-default; REVOKE from anon/authenticated; CI posture test | M | Live check | Posture test passes for every public table |
| SEC-07 ✔ | Secrets | API key committed in `legacy/`; 500-row leads CSV | `legacy/lead gen yelp api key`, `legacy/leads.csv` | — | Credential abuse | — | High | Revoke at provider; delete `legacy/`; purge history | S | Owner revokes | Key revoked; path absent from history |
| SEC-08 ✔ | Security | Open redirect / `javascript:` sink on login and OAuth callback | `src/app/login/LoginClient.tsx:155-156,262-263`; `CallbackClient.tsx:329-330` | All | Phishing; session theft | — | High | Same-origin relative-path validator used everywhere | S | — | Absolute, protocol-relative and `javascript:` values fall back to the default |
| SEC-09 ✓ | Access control | Self-service role change to `locator`/`placement_partner`/`manufacturer_partner` (denylist); GET auto-create trusts metadata for 3 staff roles | `src/app/api/auth/me/route.ts:39-42,99-133` | All | Free paid features; partner APIs | — | High | Allowlist; never read role from metadata | S | SEC-01 | Tests for each disallowed role |
| SEC-10 ✓ | Access control | `market_leader` can create admins | `src/app/api/sales/users/route.ts:30-35` | Staff | Privilege escalation | — | High | Admin-only staff creation | S | — | Non-admin → 403 |
| SEC-11 ✓ | Auth | Legacy `/api/auth/signup` creates email-confirmed accounts for any address; hard-coded admin email list | `src/app/api/auth/signup/route.ts:18-24`; `src/lib/adminAuth.ts:5-8` | All | Account takeover / admin claim | — | High | Delete route; staff roles in DB | S | — | Route 404; admin derives from DB only |
| SEC-12 ✓ | Access control | Sales reps can act on any order/lead by ID (≈23 detail routes unscoped) | e.g. `src/app/api/sales/orders/[id]/process/route.ts` | Staff | Unauthorized invoicing/data access | Customer data exposed internally | High | `assertCanAccess` shared by list and detail | M | — | Rep A cannot read or mutate rep B's records (tests) |
| SEC-13 ✓ ? | Webhooks | PayPal/PandaDoc verify only if the secret is set; PandaDoc compares the raw secret | `src/app/api/webhooks/paypal/route.ts:7-22`; `src/lib/pandadoc.ts:175-183` | Staff | Forged "paid" events | — | High | Fail closed; HMAC; re-fetch capture | S | — | Missing secret → 500; bad signature → 401 |
| SEC-14 ✓ | Data exposure | Paid lead fields, seller contacts, other users' requests via public GETs | `src/app/api/requests/route.ts`; `src/app/api/routes/route.ts` | Op, Anon | Undercuts lead revenue; privacy | Seller contacts scraped | High | Allowlisted public shapes (copy `machine-listings/publicShape.ts`) | M | — | Anonymous responses match the teaser schema exactly |
| SEC-15 ✓ | Storage | Contracts / order PDFs / proposals in public buckets with anon list policies | `013_documents_bucket.sql`; `src/app/api/sales/orders/[id]/send/route.ts:83-90` | Biz, Op | Contract/pricing exposure | — | High | Private buckets + signed URLs | M | — | Anonymous list/get fails; app uses signed URLs |
| SEC-16 ✓ | Access control | Anonymous upload of contract/receipt documents to any CRM account | `src/app/api/intake/upload/route.ts:15-75` | Staff | CRM pollution / fraud | — | High | Token- or session-scoped upload | S | — | Anonymous upload without a valid token → 401 |
| TXN-01 ✓ | Money integrity | Sales order PATCH lets the client set payment/deposit/total/invoice status | `src/app/api/sales/orders/[id]/route.ts` (~95-110) | Staff | Falsified financial state | — | High | Money state changes only from payment events or an audited admin action | S | — | Fields rejected from PATCH; audit row on admin override |
| TXN-02 ✓ | Money integrity | Smart-cooler purchases never marked paid | checkout route `:192`; no webhook handler | Op, Biz | Revenue untracked; fulfilment not triggered | Order status wrong | High | Webhook handler + ledger entry | S | — | Paid invoice moves the purchase to `paid` and writes a payment row |
| TXN-03 ✓ | Data integrity | Non-transactional multi-table writes without error checks; hard deletes with cascades (real incident) | `src/app/api/admin/dedup-leads/route.ts:44-55`; `docs/recovery/order-108-restore.md` | All | Irrecoverable data loss | Lost orders | High | Postgres functions for multi-table writes; soft delete for financial/CRM tables | L | DB types | No hard delete on financial tables; dedup is atomic |
| OPS-01 ✓ | Observability | No error tracking, monitoring or alerting | `package.json`; 356 `console.*` | All | Silent failures | — | High | Error tracking + cron/webhook/email failure alerts | S–M | — | A forced error in each class raises an alert |
| DEP-01 ✓ | Dependencies | next 16.4.2 (7 moderate), dompurify high via jspdf; CI audit should be failing | `pnpm audit --prod` | All | Known vulnerabilities | — | High | Upgrade next ≥16.4.5 and jspdf | S | — | `pnpm audit --audit-level high` clean |
| SEC-17 ✓ | Abuse | No rate limiting or CAPTCHA on public writes; login proxied server-side; assistant limiter fails open | grep; `src/lib/assistant/rateLimit.ts:26-29` | All | Spam, invoice spam, brute force | — | Medium | Edge rate limits + CAPTCHA on public forms | M | — | Limits enforced per IP/email; tests |
| SEC-18 ✓ | Ops | Crons fail open without `CRON_SECRET`; `?secret=` in URL | `src/app/api/cron/verification-reminders/route.ts:6-9` etc. | — | Unauthenticated job runs | — | Medium | Fail closed; header-only secret | S | — | Missing secret → 500 |
| SEC-19 ✓ | Privacy | Staff credentials emailed in plaintext | `src/lib/teamCredentials/emails.ts:88` | Staff | Credential exposure | — | Medium | Magic-link invites | S | — | No password appears in any email |
| SEC-20 ✓ | Hardening | No CSP/HSTS/frame-ancestors; non-constant-time compares; tokens without expiry; Yahoo state unsigned | `next.config.ts`; see 09 §4 | All | Defense in depth | — | Medium | Headers; `timingSafeEqual`; expiries; drop Yahoo | M | — | Headers present; tokens expire |

## P1: Registration, segmentation, onboarding, core journeys

| ID | Category | Description | Evidence | Affected | Business impact | Customer impact | Sev | Solution | Effort | Deps | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|---|---|
| REG-01 ✔ | Front door | Signed-out `/` serves a placeholder smart-cooler page; the real homepage never renders | `src/proxy.ts:359-371`; `src/app/smart-coolers/page.tsx:33` | Anon | Misread positioning; lost segments | Confusion | High | New homepage with intent picker; smart coolers becomes a product page | M | — | `/` renders the platform homepage; no placeholder copy anywhere |
| REG-02 ✓ | Access model | 161/192 pages gated incl. marketing; most nav/footer links → `/login` | `src/proxy.ts:28-88`; `Navbar.tsx:39-70` | Anon | Lost acquisition + SEO | Dead ends | High | Ungate marketing + teaser pages (02 §9) | M | SEC-14 | Every public nav/footer link returns 200 for anonymous users |
| REG-03 ✓ | Signup | 12 fields (10 required) incl. address; global address gate | `SignupClient.tsx:202-214`; `src/proxy.ts:402-455` | All | Signup drop-off | Friction | High | 5-field Step 1 + intent Step 2; per-action requirements | M | ACC-01 (for intent storage) | Signup = 5 inputs; gate removed; checkout asks for address |
| REG-04 ✓ | Signup | "Employee" option broken on every path; no coffee/business/supplier option; "Location Manager" jargon | `SignupClient.tsx:25-31`; `CallbackClient.tsx:133,330` | All | Mis-segmentation | Broken signup | High | Remove Employee; plain-language intents | S | — | Employee absent; 5–6 intents available |
| REG-05 ✓ | Intent | Intent lost across signup/verify/complete-profile; `next` vs `redirect`; verify doesn't sign in | `SignupClient.tsx:255-296`; `VerifyEmailClient.tsx:21-23`; `src/proxy.ts:450-479` | All | Conversion loss | Dropped into an unrelated dashboard | High | Server-stored `return_to`+`intent`; verify signs in | M | SEC-08 | E2E: "View locations" → signup → verify → lands on the locations page |
| REG-06 ✓ | Broken links | Emailed token links gated (NCA, location agreement, agreements, coffee proposals, coffee tracking) | `src/proxy.ts:40,61-82` | Biz, external | Lost signatures/deals | Asked to log in without an account | High | Fix allowlist prefixes; `noindex` | S | — | Each token URL loads anonymously |
| REG-07 ✓ | Funnel | Welcome email + CRM lead never created for email signups (`signup-lead` 401/400) | `SignupClient.tsx:262`; `signup-lead/route.ts:16,42` | All | Lost leads | No welcome | High | Fix the call (auth + fields) or create server-side at signup | S | — | Every signup produces one lead + welcome email |
| REG-08 ✓ | SEO | Root canonical inherited by every page; gated sitemap URLs; doubled titles; no indexable listings | `src/app/layout.tsx:42-44`; `src/app/sitemap.ts` | Anon | Organic traffic forfeited | — | High | Per-page canonicals; public sitemap; teaser listing pages | M | REG-02 | Canonicals correct; sitemap only 200 URLs |
| REG-09 ✓ | Funnel | Guest purchases (machines, locator service) create no account; request-location success bounces to a login wall | `src/app/request-location/page.tsx:140`; smart-cooler/locator checkouts | Anon | Lost relationships | Dead end | Medium | Provisional account of the right org kind + claim email; success page with tracker | M | ACC-01 | Every guest transaction yields a claimable account |
| ACC-01 ✓ | Architecture | One `role` column does five jobs; no orgs/workspaces; 9 side mechanisms | 03 | All | Blocks segmentation and multi-role | Irrelevant UI | High | Orgs + memberships + enrollments + entitlements + staff roles; `getActor` | XL | SEC-01..02 | All roles migrated; `profiles.role` read-only then dropped |
| ACC-02 ✓ | Architecture | "Locator" modelled three ways; two locator programs | 03 §5 | Loc | Confusion; starved marketplace | Two onboardings | High | One locator org + enrollment | L | ACC-01, D4 | One locator identity; one onboarding |
| ACC-03 ✓ | Segmentation | Coffee/guest buyers typed as operators; operator gates and upsells fire for them | `src/lib/auth/provisionalAccount.ts:117,142` | Biz | Wrong UX | Irrelevant UI | High | Business org kind | M | ACC-01 | Coffee buyers land in Business workspace |
| NAV-01 ✓ | Navigation | Same nav for every role; manufacturer has no nav; storefront customers see blocked links | `Navbar.tsx:39-63,492-590` | All | Clutter | Confusion | High | Workspace-scoped shell (07) | L | ACC-01 | Each workspace shows only its ≤7 items |
| NAV-02 ✓ | Dashboard | One 1,281-line dashboard, mostly promotional; staff land there too | `src/app/dashboard/page.tsx` | All | Low activation | No next step | High | Per-workspace homes; staff → `/staff` | L | NAV-01 | Every home has a next-step card + status cards |
| ONB-01 ✓ | Onboarding | Locator re-pending on profile edit; rejected shown as under review; admin alert never sent; approval not enforced server-side | `dashboard/profile/page.tsx:152`; `me/route.ts:135`; `welcomeEmail.ts:86`; `dashboard/page.tsx:610` | Loc | Locator churn | Stuck accounts | High | Fix each; then unified enrollments | S (fixes) | — | Edits don't change status; rejected shows rejected; admin alerted |
| ONB-02 ✓ | Onboarding | No lifecycle reminders (verify, abandon, invite expiry); due-soon/inventory crons unscheduled; daily digest never sends | `vercel.json`; `src/app/api/cron/*` | All | Lost activation | — | Medium | Lifecycle reminder engine (08 §5) | M | — | Reminders sent at 1/3/7 days; crons scheduled |
| ONB-03 ✓ | Onboarding | Supplier: no signup option, no nav, rejection reason never shown, no emails; data re-asked 3× | `src/app/manufacturer/apply/page.tsx` | Sup | Supplier acquisition | Opaque process | Medium | Supplier workspace + enrollment engine | M | ACC-01 | Reason visible; emails on each transition |
| ONB-04 ✓ | Onboarding | Storefront: invite-only (walk-ins dead-end); invitees re-verify and enter an address; silent claim-by-email can hijack an operator's dashboard | `src/proxy.ts:143-185`; `src/app/dashboard/page.tsx:336-342` | SF | Blocks operators' own acquisition | Lost dashboard | Medium | Request-access; prefilled invite; confirm before linking | M | ACC-01 | Walk-in can request access; no silent linking |
| ONB-05 ✓ | Onboarding | Auto-published public operator listing with made-up defaults | `src/app/api/auth/me/route.ts:165-199` | Op | Misleading directory | Unconsented publication | Medium | Opt-in listing | S | — | No listing without explicit opt-in |
| ONB-06 ✓ | Onboarding | Financing: existing email → 409, answers lost; claim link is a coffee URL | `src/app/api/financing/route.ts:379` | Op | Lost applications | Re-type everything | Medium | Attach to existing account + magic link | S | — | Existing-email submission succeeds |
| ONB-07 ✓ | Onboarding | `listUsers()` without pagination in signup/resend | `signup-email/route.ts:49`; `resend-verification/route.ts:12` | All | Breaks past ~50 users | Raw 500s / silent non-delivery | Medium | Look up by email in DB | S | — | Works with >1,000 users (test) |

## P2: Conversion, usability, efficiency

| ID | Category | Description | Evidence | Affected | Sev | Solution | Effort | Deps | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|---|
| REV-01 ✓ | Revenue | Lead Generator renewal never invoiced; access never expires; unmetered Google Places | `src/lib/leadGeneratorSubscription.ts:24-27`; `leadGeneratorAccess.ts` (~187) | Op | High | Fix renewal + expiry + quota, or free metered lead magnet (D6) | M | — | Lapsed subscription loses access; per-user quota enforced |
| REV-02 ✓ | Revenue | Featured checkout returns 503; CTAs still shown | `src/app/api/featured-subscription/route.ts:73-75` | Op | High | Remove CTAs now; rebuild or drop (D7) | S | — | No broken CTA in UI |
| REV-03 ✓ | Revenue | Request-location no longer feeds placement marketplace (INFERRED) | `lib/marketplace/contracts.ts:34`; `lib/workflows/paymentSync.ts:412` | Op, Loc | High | Publish on intake | S | D4 | New request appears to placement partners |
| REV-04 ✓ | Revenue | Every checkout ends on QuickBooks hosted page; no on-site confirmation or cross-sell | 9 checkout routes | All | Medium | Unified checkout service + confirmation page | L | — | Confirmation page with tracked next-step offer |
| REV-05 ✓ | Revenue | Equipment pricing inconsistent (7.9% fees on one path, none on the other); 4 purchase paths | `src/lib/checkoutFees.ts` | Op | Medium | One catalog + one fee policy (D3) | L | REV-04 | Same product = same price on every path |
| REV-06 ✓ | Revenue | No standing coffee orders or reorder reminders | coffee code | Biz, SF | Medium | Standing orders + reminders | M | ONB-02 | Customer can schedule recurring delivery |
| ANA-01 ✔ | Analytics | No analytics consumer; events only on a dead page; no UTM/referrer capture | `src/lib/analytics.ts` | All | High | `track()` + events table + attribution (12 §6) | M | — | Core funnels queryable end-to-end |
| UX-01 ✓ | UX | Duplicate location flows (`/locators` vs `/request-location`), same H1; no public path for a business that wants vending | screenshots | Op, Biz | Medium | One "Get locations" + one "Get vending" flow | M | REG-01 | One flow per intent |
| UX-02 ✓ | UX | Floating financing button on every page, covers mobile content | `src/app/components/FinancingFab.tsx:13` | All | Medium | Remove; contextual slots | S | — | No floating button |
| UX-03 ✓ | UX | Placeholder stats live; orphan section; second brand ("Apex AI Vending", "VendHub"); doubled title | `src/app/smart-coolers/page.tsx:30-34,354-367`; `request-location/page.tsx:186` | Anon | Medium | Remove/replace; brand policy (D13) | S | — | No placeholder or off-brand copy |
| UX-04 ✓ | Accessibility | Primary green fails AA; unlabeled signup/login inputs; no skip link; 0 `aria-invalid` | `globals.css:4-16`; `LoginClient.tsx:334-352` | All | Medium | Token change; labels; skip link | S–M | — | axe: 0 serious violations on public pages |
| UX-05 ✓ | Visual | Theme incoherence (dark coffee → light checkout → cream storefront); 2 brand greens; 1,000+ ad-hoc greens | G notes §3 | All | Low | Design tokens; one app theme | M | — | Tokens only; lint rule against raw greens |
| UX-06 ✓ | UX | "Legacy Mode" label; jargon ("tenant", "Gondola", "Hearth", 4 locator names) | `ModeSwitch.tsx:29` | All | Low | Copy pass | S | — | Glossary enforced |
| ADM-01 ✓ | Staff UX | Admin: 5,024-line page, 23 ungrouped entry points, no overview; `/admin` has no layout guard | `src/app/admin/page.tsx`; `admin/layout.tsx` | Staff | Medium | Staff console + review queue; server layout guard | L | ACC-01 | Review queue home; non-staff get 404 at layout |
| ADM-02 ✓ | Staff UX | CRM sidebar 22 flat items; `sales_manager` has no CRM link; UI/server level mismatch | `src/app/sales/layout.tsx:65-72`; `Navbar.tsx:572` | Staff | Low | Group; fix levels | S | — | Levels match server |
| TEC-01 ✓ | DB | Schema not rebuildable from migrations; mixed numbering; rewritten migration; no `config.toml` | 13 §2 | — | High | Baseline from prod + Supabase CLI | M | — | Fresh DB from migrations == prod schema diff |
| TEC-02 ✓ | Types | No generated DB types; untyped service-role client | `src/lib/types.ts:271-279` | — | High | `supabase gen types` + typed client | M | TEC-01 | Build fails on unknown column |
| TEC-03 ✓ | Scale | Unpaginated/capped queries with in-JS aggregation; ~220 unindexed FKs | 13 §2 | Staff | Medium | Pagination, DB aggregation, indexes | L | TEC-02 | Dashboards correct at 10k rows (test fixture) |
| TEC-04 ✓ | Duplication | 9 checkout endpoints, >7 agreement stores, 5 payout rails, 3 commission ledgers, 42 email clients | 11 §1 | — | Medium | Consolidate (phased) | XL | ACC-01 | One service per concern |
| TEC-05 ✓ | Tests | No e2e; 3 `.tsx` tests never run; money and permission code untested | `vitest.config.mts` | — | High | Include `.tsx`; e2e smoke for 5 journeys; authz tests | M | — | CI runs e2e smoke; coverage on authz/payout code |
| TEC-06 ✓ | Reliability | Fire-and-forget emails; cron windows; no locks; raw `error.message` returned (449 places) | 13 §2 | All | Medium | `after()`; idempotent jobs; error mapper | M | — | No raw DB errors returned |
| TEC-07 ✓ | Money | Cents vs dollars mixed (~43 vs ~61 columns) | migrations; `147_*` | — | Medium | Integer cents convention | L | TEC-02 | All money columns in cents |
| TEC-08 ✓ | Lint debt | 1,798 suppressed violations, growing | `eslint-suppressions.json` | — | Low | Ratchet in CI | S | — | Suppression count can only fall |
| TEC-09 ✓ | Docs | No README, architecture, runbooks, backup policy; `.env.example` missing 56 vars | — | — | Medium | Write them | M | — | New engineer can run locally from README |

## P3: Automation and future

| ID | Description | Solution | Effort | Deps |
|---|---|---|---|---|
| FUT-01 | Remove payroll/HR from the platform | Migrate to a payroll provider; archive data | L | D9 |
| FUT-02 | Assistant / business plans / commerce quotes (flag-off, ~100 files) | Go/no-go; archive if no-go | S (decision) | D8 |
| FUT-03 | Remove Pipelines + PayPal + PandaDoc | Migrate open items to deals → orders | M | — |
| FUT-04 | Consolidate the agreement engine | One engine, one signature store | L | ACC-01 |
| FUT-05 | Unified ledger + single payout rail | Ledger tables; Dwolla only | XL | TXN-* |
| FUT-06 | Personalized recommendations (location matches, reorder predictions) | Rules first, then models | L | ANA-01 |
| FUT-07 | Delegated access: operator seats, business multi-site, spend limits | Org members + site assignments | L | ACC-01 |
| FUT-08 | Lender workspace / financing API | When a lender partner exists | XL | D15 |
| FUT-09 | Inventory forecasting | Resume when coffee volume justifies it | — | — |
