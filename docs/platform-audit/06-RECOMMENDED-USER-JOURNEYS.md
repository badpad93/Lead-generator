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
