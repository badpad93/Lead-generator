# 08 — Onboarding Redesign

## 1. Principles

1. **Identity first, intent second, details only when needed.** Signup is five inputs; everything else is progressive.
2. **Ask once.** Every later form prefills from what we already know. No field is typed twice across signup, onboarding, checkout and payout.
3. **Gate actions, not pages.** Replace the global contact gate with per-action requirements.
4. **Every pending state has a next step, an ETA and a notification**, for the user *and* for staff.
5. **One engine for every application type**: one status vocabulary, one reminder scheduler, one notification matrix.

## 2. What to ask, and when

| Data | Today | Target moment |
|---|---|---|
| Name, email, password | Signup | Signup (Step 1) |
| Persona / intent | Signup chip (4 options, one broken) | Step 2 (5 options, pre-selected from the CTA) |
| Phone | Signup (required) + proxy gate | First human handoff (location request, financing, service request) or checkout |
| Full mailing address | Signup (required) + proxy gate | Checkout / shipping, or business site address for Business orgs |
| Company name | Signup (optional) | Step 3 questions for operator, business, supplier |
| Territory / ZIP / radius | Never (operator); scattered (locator) | Step 3 questions (operator, locator) |
| Fleet size, machine types, stage | Never | Step 3 questions (operator) |
| W-9 / TIN | Placement onboarding, payroll | First payout approval |
| Bank details | **Profile page, plaintext, publicly leaked** | First payout, through the processor (Dwolla funding source); never stored raw |
| Agreements | Various; coffee unenforced | Inline, immediately before the action that requires them |
| Sales-rep referral | Free text at signup | `?ref=` code captured as attribution; optional field at Step 3 |

## 3. Onboarding per workspace

| Workspace | Step 3 questions (one screen) | Required before first value | Deferred until |
|---|---|---|---|
| Operator (new) | ZIP, budget band, machine interest | — | Address at checkout; phone at first location request |
| Operator (established) | ZIP + radius, number of machines, machine types | — | Directory listing is opt-in, not automatic |
| Locator | Territory ZIP + radius, categories | Locator agreement before the **first submission** | W-9 + bank at **first approved sale**; ID check at approval if required (D5) |
| Business | Business name, site address, interest (coffee / vending / micro market) | — | Coffee supply agreement before the **first brewer order** |
| Supplier | Company, supplier type, categories | Supplier agreement before submitting the application | Bank at approval |

## 4. Onboarding checklist component

One reusable component per workspace home. It reads server-computed requirements, so it stays consistent with enforcement.

```
┌───────────────────────────────────────────────┐
│ Get set up                         2 of 4 done │
│ ✓ Create your account                          │
│ ✓ Tell us about your route                     │
│ ○ Browse 14 location requests near 75201  →    │
│ ○ Add payout details (needed to get paid) →    │
└───────────────────────────────────────────────┘
```

## 5. Unified application and lifecycle engine

Replace four status columns (`locator_status`, `coffee_application_status`, `manufacturer_partners.status`, `placement_partners.onboarding_complete`) with one table:

```
program_enrollments
  id, org_id, program (locator|placement|coffee|storefront|supplier)
  status (draft|submitted|changes_requested|approved|rejected|suspended)
  reason, reviewed_by, reviewed_at, submitted_at, current_step, data jsonb
```

**Notification matrix** (email + in-app), the same for every program:

| Event | Applicant | Staff |
|---|---|---|
| draft idle 1 / 3 / 7 days | reminder with deep link | — |
| submitted | confirmation + ETA | review-queue alert |
| changes requested | email with reason + link | — |
| approved | email + next-steps checklist | — |
| rejected | email with reason + resubmit path | — |
| suspended | email with reason + contact | — |

**Reminder scheduler:** generalize `src/lib/paymentReminders.ts` (the one reminder engine that works) into a `lifecycle_reminders` table processed by a single idempotent cron. Rules:
- "due at or before now and not sent", rather than exact one-hour windows
- a per-row lock

## 6. Specific fixes this redesign absorbs

These are listed in 17 as standalone quick wins, because they can ship before the redesign:
- Remove the "Employee" chip.
- Fix `signup-lead` auth so welcome emails and CRM leads are created.
- Stop resending `role` from the profile page (locator re-pending bug).
- Show "Rejected" correctly.
- Call the locator admin alert.
- Paginate `listUsers()`, or replace it with a profile lookup.
- Unify `next` and `redirect`; carry the redirect through signup, verification and complete-profile.
- Make the verification link sign the user in.
- Remove the auto-published operator listing.
- Make the storefront claim-by-email ask before linking.
- Stop the coffee "application" (auto-approve) and enforce the agreement at the first order.
- Prefill `/post-request` and `/coffee/apply` from the profile.
- Contractor onboarding and payroll prefill from the application.
- Staff invited by magic link, not a plaintext password.
- Show manufacturer rejection and changes-requested reasons, and send emails.
- Financing: attach to an existing account instead of returning 409.

## 7. Success measures

These need the instrumentation in 12:
- Signup completion: Step 1 → Step 2 → verified.
- Median time to first meaningful action per workspace.
- Onboarding checklist completion at day 7 per workspace.
- Pending-approval median review time (staff SLA).
- Abandoned-wizard recovery rate after reminders.
