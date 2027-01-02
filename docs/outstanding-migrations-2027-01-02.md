# Outstanding migrations, 2027-01-02

Found by replaying every file in `supabase/migrations` on a local database and comparing tables, columns, defaults, constraints, policies, indexes, triggers, grants and functions with production (read-only, metadata and counts). Nothing here has been applied to production by this work.

## To apply

Run each on staging first. Every file can be run twice safely.

| # | File | What it fixes | Status |
|---|---|---|---|
| 1 | `20270102100000_machine_listings_server_only_access.sql` | Anyone with the public key can read seller contact details, admin notes and wholesale prices; sellers can approve their own listing | New draft |
| 2 | `189_assistant_privileges.sql` | `anon` and `authenticated` hold more table privileges on the assistant tables than intended (row-level security still limits reads) | In the repo, not in effect |
| 3 | `20270102100100_restore_missing_constraints.sql` | Signed location agreements and e-sign PDFs are rejected by `sales_documents`; two CRM lead types and the "Pending Approval" listing status are rejected; leads with deals cannot be deleted; deep PII check missing | New draft (from 012, 071, 073, 074, 148c) |
| 4 | `20270102100200_restore_missing_indexes_and_triggers.sql` | 27 indexes and 7 workflow `updated_at` triggers | New draft (from 015, 016, 125) |
| 5 | `20270101200000_outreach_outbox.sql`, `20270102000000_outreach_calendly_bookings.sql` | Tables for Apex outreach; see `apex-outreach-owner-checklist.md` | In the repo, not applied; needed only when outreach goes live |

## Owner decision first

| File | Decision |
|---|---|
| `20270102100300_coffee_supply_agreement_v5.sql` | Owner approved $500 per brewer per month for new agreements. Supersedes the unapplied v4; do not apply v4 on production. Review and rehearse v5 in staging, deploy the compatible app, then activate v5 with owner approval. Existing signed contracts remain unchanged. |
| Zero defaults on `purchase_agreements` (from `183_agreements_for_every_order.sql`) | Production still has the old defaults (for example $3,700 machine price, $375 freight, $50 storage) for any value the code leaves out; the repo intends 0. File 183 itself can no longer run: a later migration changed the view it creates, so it fails and rolls back. If you want the zero defaults, they need a short new file. Do not run 181, which sets different defaults. |

## Do not apply as written

- `182_order_items_taxonomy_and_price_backfill.sql`. Its CHECK rejects `coffee` and `shipping`, which `src/lib/coffeeCrmMirror.ts` still writes, so new storefront orders would fail to copy into the CRM. It also rewrites totals on open orders. It needs a code change and its own review.
- `006_enable_realtime.sql`. `vending_requests` and `lead_purchases` are not in the realtime publication, so live updates on those pages do nothing until a refresh. Publishing them is a privacy decision; review the columns first.

## Already applied, recorded here

These ran in production but had no file on `main`. Do not run them again (harmless if you do).

- `20270101190751_financing_applications_server_only_writes.sql`
- `20261229100000` to `20261229100400`, the five reconcile files, copied unchanged from `claude/migration-reconciliation`. Their SQL matches production's migration log exactly, comments aside.

## Limits of the comparison

- One-off data updates (for example 029, 062, 162, 178) leave nothing in the schema to compare, so most were not verified.
- Seeded tables were checked for presence, not row by row.
- Production's extra objects with no file here (`leads`, `messages`, `runs`, `geocode_cache`, `locations_pricing_backup_20260831`) were left alone.

## Test the drafts

```bash
scripts/migration-reconciliation/verify-20270102-drafts.sh
```
