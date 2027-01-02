# S4-02A: Vending Trader

The pre-owned equipment marketplace, powered by Vending Connector. It reads the existing `machine_listings` table, uses the existing accounts, contact gate, seller form, approval screen and inquiry table, and needs no migration.

## What counts as used equipment

`src/lib/vendingTrader/classification.ts` is the only place this is decided. Rules apply in order:

| Class | Rule | Where it appears |
|---|---|---|
| Manufacturer equipment | Has a manufacturer partner, a brand or a wholesale price | New equipment and brand pages, as before |
| New equipment | Condition is `new` | New equipment, as before |
| Resale (used) | Condition is `like_new`, `good`, `fair` or `for_parts` | Vending Trader, once `active` and with a usable city and state |
| Needs condition | No condition, or one not listed above | Neither; administrators can filter for it |

A missing manufacturer never makes a machine "used". No listing is moved, copied or changed. Sellers now have to state a condition.

Production held 8 listings when this was built (read-only counts): 7 active, 1 rejected, all `new`. Vending Trader therefore opens empty and says so.

## Routes and access

| Route | Access |
|---|---|
| `/vending-trader` | Public: categories, limited previews, how it works, FAQ. Indexed. |
| `/vending-trader/browse` | Account with complete contact details. Filters, sort and page live in the URL. |
| `/vending-trader/[id]` | Same. Only live resale machines; anything else is "no longer listed". |
| `/vending-trader/sell` | Same. Leads to the existing `/post-machine`. |
| `POST /api/machine-listings/[id]/inquiry` | Same. At most 5 open messages per buyer and machine. |
| `GET /api/machine-listings/mine` | The signed-in seller's own listings |
| `GET /api/admin/machine-listings/inquiries` | Administrators |

`GET /api/machine-listings/[id]` used to return a listing in any status to anyone with its id. It now answers 404 for unpublished listings unless the caller is the seller or an administrator, and both public listing reads withhold resale machines from signed-out callers.

Registration keeps only an internal path such as `/vending-trader/browse?category=snack&state=TX`; no listing details go in the address.

## Inquiries

Saved in `commerce_listing_inquiries` with the buyer and the machine, emailed to the team, confirmed to the buyer and listed in Admin > Machine Listings. There is no lead assignment, second pipeline or automated outreach. The seller is contacted by the team.

## Known limitations

- **Database access rules.** `machine_listings` row-level security allows any reader (`USING (true)`) and lets a seller update their own row, including `status`. Someone using the public database key directly could read contact fields or publish without approval. The app itself never does this, and every app read and write of the table uses the server. This predates S4-02A. The fix is drafted in `supabase/migrations/20270102100000_machine_listings_server_only_access.sql` and is not applied yet.
- Sellers cannot edit a submitted machine; they contact the team.
- "Excellent", "Refurbished" and "Needs Repair" need a change to the condition CHECK constraint.
- A resale listing opened at its old `/machines-for-sale/[id]` address still shows the older page to signed-in users.
- Make filtering reads up to the distinct makes in stock; very large inventories would want an indexed or materialised list.

## Shipping: fields today and needed later (not built)

Exists: `includes_delivery`, `delivery_fee_cents`, `includes_install`, `city`, `state`, `dimensions_text`, `weight_lbs`, and, for manufacturer equipment, `manufacturer_shipping_notes` and `lead_time_days`.

Coordinated freight would need: pickup street address and ZIP (private), structured length/width/height, loading dock, liftgate, stairs, elevator and ground-level flags, doorway width, pickup contact and hours, disconnection and prep status, and a separate shipment record (quote, carrier, service level, insurance, pickup and delivery dates, tracking, proof of delivery). `dimensions_text` is free text and cannot be used to rate freight.

## Payments and QuickBooks: integration points (not built)

- **Checkout.** `machine-listings/[id]/checkout` and `lib/checkoutFees.ts` charge a 5% broker fee and a 2.9% processing fee to buyers of existing equipment. A 15% seller commission is a different model. It needs its own order type and must not reuse or alter these. Vending Trader has no Buy Now.
- **Vendor and bill pattern.** `lib/marketplaceQb.ts` drains queued payouts into QuickBooks: find or create a vendor, then create a bill, idempotently by row status. That pattern can be reused for sellers.
- **A bill is not a payment.** A QuickBooks vendor bill is an accounting entry. It does not move money by ACH; funds move only when someone pays the bill, or through a payout provider.
- **Do not reuse the bank-details handling.** `marketplaceQb.ts` writes routing and account numbers for placement partners into QuickBooks vendor notes. Used-machine sellers should enter bank details only with a payout provider, which keeps them; this app would store a token and a status. The existing behaviour deserves its own review.
- **Order of events to design:** payment received, seller confirmation, pickup or delivery confirmation, hold period, commission and refund handling, seller tax information, then bill and payout.

## Rollback

Revert the S4-02A commits. There is no schema or data change to undo. Inquiries already saved stay in their existing table.
