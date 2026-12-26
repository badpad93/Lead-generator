# Phase 0B: Customer and Staff Impact (sanitized)

*2026-12-25. Applies when the Phase 0B pull request is merged, which deploys it. Nothing below has been sent: the drafts are for the owner to use.*

## Impact by group

| Group | What changes | Could it interrupt business? | Mitigation |
|---|---|---|---|
| **Sales representatives and sales managers** | Their screens never showed the control, but the server would have accepted a direct request. It is now refused | No: their screens don't change | — |
| **Directors of sales and market leaders** | Can no longer mark a sales order or workflow as paid or part-paid by hand. They can still set "unpaid", "refunded" and "not applicable" on workflows | **Yes, if** they confirm off-platform payments (cheque, cash, wire) today | Tell them before release. Make sure at least one administrator is reachable each working day to confirm payments. Payments through QuickBooks still update automatically |
| **Administrators** | No change to what they can do. Access still comes from the database role or, for now, the legacy list | No | Before the legacy list is switched off: confirm each administrator's database role, then test on a preview |
| **Administrators who rely on the legacy list** | Nothing changes until the owner deliberately switches the list off | Only if switched off before roles are confirmed | Follow the staged procedure. Switching back is immediate |
| **Pending locators** | Lose free Lead Generator access until approved. They see a clear "under review" message and no price | Possibly, for anyone currently using it while pending | Check how many are affected. Consider approving active, legitimate locators before release. Optionally send the draft below |
| **Refused locators** | Lose Lead Generator access and see a plain "not approved" message | Unlikely | Their decision email already explains the outcome |
| **Approved locators, placement partners, staff, paying operators** | No change | No | — |
| **Customers with outstanding agreements** | No change from Phase 0B. Phase 0A's signing-link change is already live | No (from 0B) | — |
| **Existing document links** | No change from Phase 0B. Once M3 is applied, old public links stop working and the app issues fresh links | At M3, for anyone with a saved old link | The app creates a fresh link when a document is viewed. Staff re-send documents from the app if asked |
| **Payment and payout workflows** | Automatic payment updates unchanged. Payout emails remain masked (Phase 0A) | No (from 0B) | Confirm in production that payment notification settings exist |
| **Coffee customers** | No change. The 14-business-day delivery notice remains | No | — |

## Changes that could interrupt normal operations

1. **Manual payment confirmation now needs an administrator (B1).** Mitigation: a named administrator on duty, and the leadership message below.
2. **Order-line removal and some deletes are likely blocked in production today.** This is not caused by Phase 0B: the cause is the missing database update M4. Mitigation: apply M4 (with owner approval) and send the interim sales message below.
3. **Scheduled jobs and integration notifications may be refused** if production settings are missing. This is not caused by Phase 0B. Mitigation: the administrator checks in the restricted runbook.

## Internal communication drafts (not sent)

### To directors of sales and market leaders (B1)

> **Subject: Manual payment confirmations now go through an administrator**
>
> From [date], confirming a payment by hand (cheque, cash, wire or any payment QuickBooks didn't record) is done by an administrator only. Payments made through QuickBooks still update orders automatically.
>
> If a customer has paid and the order hasn't updated, send [administrator name] the order number, the amount, the payment method and the payment reference. They'll verify it and record it, normally the same working day.
>
> This keeps every manual payment independently checked and recorded. Thank you for helping us protect our customers and our books.

### To sales staff: interim notice (only if M4 isn't applied yet)

> **Subject: Removing order lines is temporarily unavailable**
>
> You may see a message that removing a line item or deleting a draft order is temporarily unavailable. Nothing has been lost. We're finishing a database update that keeps a recoverable copy of every deleted item. Until then, please [add a note to the order / ask an administrator]. We'll let you know as soon as it's back.

### To pending locators (B4, optional)

> **Subject: Your Vending Connector locator account**
>
> Thanks for joining Vending Connector as a locator. Your account is currently being reviewed. Once you're approved, you'll be able to list locations, and the Lead Generator is included free. There's nothing to pay.
>
> We'll email you as soon as the review is complete. If you have questions in the meantime, reply to this email.

### To administrators (B2, before the legacy list is switched off)

> **Subject: Administrator access check**
>
> We're retiring an old built-in list of administrator email addresses. Administrator access will come only from your account's role. Before we switch the list off, please sign in, open the admin area and confirm it works. Reply "confirmed" or tell us if anything is missing. If anything goes wrong after the switch, it can be reversed immediately.
