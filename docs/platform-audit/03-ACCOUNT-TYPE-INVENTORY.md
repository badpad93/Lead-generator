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
