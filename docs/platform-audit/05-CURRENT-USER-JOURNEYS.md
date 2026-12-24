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
