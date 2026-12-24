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
