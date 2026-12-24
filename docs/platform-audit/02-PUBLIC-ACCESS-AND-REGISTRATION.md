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
