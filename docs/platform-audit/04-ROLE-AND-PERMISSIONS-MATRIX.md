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
