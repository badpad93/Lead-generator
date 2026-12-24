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
