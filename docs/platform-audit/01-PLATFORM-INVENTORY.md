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
