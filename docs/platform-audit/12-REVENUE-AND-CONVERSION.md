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
