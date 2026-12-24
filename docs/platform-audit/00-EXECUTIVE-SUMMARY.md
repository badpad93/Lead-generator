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
- [01 Platform inventory](01-PLATFORM-INVENTORY.md)
- [02 Public access & registration](02-PUBLIC-ACCESS-AND-REGISTRATION.md)
- [03 Account types](03-ACCOUNT-TYPE-INVENTORY.md)
- [04 Roles & permissions](04-ROLE-AND-PERMISSIONS-MATRIX.md)
- [05 Current journeys](05-CURRENT-USER-JOURNEYS.md)
- [06 Recommended journeys](06-RECOMMENDED-USER-JOURNEYS.md)
- [07 Dashboards & navigation](07-DASHBOARD-AND-NAVIGATION-DESIGN.md)
- [08 Onboarding](08-ONBOARDING-REDESIGN.md)
- [09 Access control](09-ACCESS-CONTROL-AND-DATA-ISOLATION.md)
- [10 Simplicity review](10-PRODUCT-SIMPLICITY-REVIEW.md)
- [11 First principles](11-FIRST-PRINCIPLES-REVIEW.md)
- [12 Revenue & conversion](12-REVENUE-AND-CONVERSION.md)
- [13 Technical health](13-TECHNICAL-HEALTH.md)
- [14 Roadmap + Claude Code prompts](14-IMPLEMENTATION-ROADMAP.md)
- [15 Testing](15-TESTING-AND-ACCEPTANCE-CRITERIA.md)
- [16 Decisions](16-DECISIONS-REQUIRED.md)
- [17 Issue register](17-MASTER-ISSUE-REGISTER.md)
