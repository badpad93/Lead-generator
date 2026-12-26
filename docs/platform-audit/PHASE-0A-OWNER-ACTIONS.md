# Phase 0A: Owner and Administrator Actions (sanitized)

These steps need a person with production access or a business decision. **Code can't do them, and none of them has been done.** The detailed version, with exact checks and queries, is in the restricted documentation.

## Urgent containment (do now; no deployment needed)

The weaknesses fixed on the branch are **still present in production**, and this repository is **public**. These steps reduce exposure before and during deployment.

| # | Action | Why | Done when |
|---|---|---|---|
| U1 | **Revoke the Yelp API key** that was committed to the repository in February 2026. Issue a replacement only if the legacy lead script is still used, and keep it in an environment variable | It has been readable in a public repository for about 10 months. Deleting the file doesn't revoke it | The Yelp developer portal shows the key revoked |
| U2 | **Decide where the restricted audit lives,** and consider making the repository **private** | The fixes, and earlier versions of the detailed audit, are public while production is unpatched. Store the restricted audit archive in an access-controlled location (a private repository or a restricted drive), never in this repository | Restricted copy stored; repository visibility decided |
| U3 | **Apply the access-rules migration (M1) to production as soon as it passes on a preview database.** It works with the current live code | It closes the largest exposure (profile and banking data, unrestricted edits) without waiting for the code deployment | M1 verification checks pass |
| U4 | **Change every password that was sent by the old "Send Credentials" email**, and ask recipients to delete those emails. The send history lists recipients and system names (no passwords were stored). Also review the email provider's stored-message retention | Those passwords sit in plain text in mailboxes and provider history | Every listed password changed |
| U5 | **Review privileged accounts** (admin, sales leadership, partner roles) and demote any you don't recognise | Before the fix, privileged roles could be self-granted | Every privileged account confirmed |
| U6 | **Confirm the QuickBooks connection is your company.** If it isn't, disconnect it and reconnect as an admin, then review recent invoices and payments | The connection could previously be replaced by anyone | Company name confirmed |
| U7 | **Get legal advice on the banking-detail exposure** | Banking details were publicly retrievable. There may be notification obligations | Written guidance on file |

## After M1 is applied

| # | Action |
|---|---|
| A1 | Run the M1 verification checks. If they show the unsafe rules **were** live, issue new signing links for every unsigned location or non-circumvention agreement, and review signed agreements for unexpected changes |
| A2 | Confirm your own profile has the admin role, so the hard-coded admin list can be retired (decision B2) |

## Before the code deployment: required settings

The new code **fails closed**: a missing secret stops that job or integration instead of running it unprotected.

| # | Setting | Needed by | If missing |
|---|---|---|---|
| E1 | Scheduled-job secret | All scheduled jobs | Jobs stop (reminders, reconciliation, invoice sweeps) |
| E2 | PayPal webhook ID, client ID and secret | PayPal payment notifications | PayPal events refused (PayPal retries) |
| E3 | E-signature webhook shared key, matching the provider configuration | E-sign completions | Completions refused |
| E4 | Payout-provider webhook secret | Payout status updates | Updates refused |
| E5 | QuickBooks webhook verifier and client secret | Payment notifications; reconnecting | Payment events refused; can't reconnect |
| E6 | Alert destination URL (optional) | Error alerts | Alerts appear only in hosting logs (search `[ops-alert]`) |

Confirm in the e-signature provider's settings that a shared key is configured and how signatures are sent. The fix follows the provider's documented scheme.

## Credentials requiring rotation or revocation

No values are reproduced anywhere in the repository or the documentation.

| Credential | Action | Item |
|---|---|---|
| Yelp API key (committed to the public repository) | Revoke; replace only if needed | U1 |
| Staff passwords previously sent by email | Change each one | U4 |
| Agreement signing links (if the unsafe database rules were live) | Reissue for unsigned agreements | A1 |
| QuickBooks connection (if it isn't your company) | Disconnect and reconnect as admin | U6 |

The full scan of current files and the complete git history found no other committed credentials. Production-only secrets were never in the repository, so this audit creates no reason to rotate them.

## Business decisions

| # | Decision | Context / outcome | Recommendation / status |
|---|---|---|---|
| B1 | Who may mark an order **paid by hand** (cheque, cash, wire) | **Decided: administrators only.** Implemented on the Phase 0B branch: other roles are refused and must ask an administrator to verify the payment. Each confirmation stays in the audit trail | Not deployed |
| B2 | When to retire the hard-coded admin list | **Decided: retire after the owner's database admin role is verified.** The Phase 0B branch adds an off switch (default: unchanged) and logs any grant that relies on the list | Switch off after A2; delete the list after a clean period |
| B3 | Move old contracts, order documents and call lists out of public storage | **Decided: dry-run review only.** The script now refuses to apply without a separate approval flag, and can write a private review file | Apply only after a separate approval |
| B4 | Locators get the free lead tool before approval | **Decided: approved locators only.** Implemented on the Phase 0B branch. Admin override and active placement-partner contracts still grant access | Not deployed |
| B5 | Tell admins that credential emails no longer contain passwords | Platform access now uses a one-time setup link | Before deploy |
| B6 | Long-term home for banking details | Still stored in the platform database; now never emailed or listed. Moving them to the payout processor is later-phase work | Plan for Phase 1 |
| B7 | Business contact list committed to the repository (public listing data) | Not private customer data, but it doesn't belong in a public repository | Remove it from the repository |

## Restrictions encountered during this work

- **Publishing:** an automated safety check blocked several earlier attempts to push the detailed audit. The remediation branch was later pushed at the owner's request, and the detailed audit was then removed from it. Older commits on that branch still contain it; see PHASE-0A-DEPLOYMENT-PLAN.md, "Publishing status".
- **Backups:** the restricted audit exists only in a temporary development container and in the archive sent to the owner. The container is deleted when the session ends. **The owner's copy is the only durable one.**
- **Verification:** the tests use synthetic data and a local database. Third-party behaviour (QuickBooks, PayPal, the e-signature and payout providers, email delivery, the hosting platform's storage) couldn't be verified without production access, which was not used.
