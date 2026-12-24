# Phase 0A — Owner Actions

These steps need a person with production access (Supabase, Vercel, Yelp, QuickBooks, PandaDoc, PayPal, Dwolla) or a business/legal decision. **Code cannot do them.** Nothing in this list has been done.

Ordered by urgency. Items marked **Before deploy** must be done before (or in the same window as) the code deploy, or a feature will stop working.

## Do now: no deploy needed

| # | Action | Why | How to confirm |
|---|---|---|---|
| O1 | **Revoke the Yelp API key** that was committed in `legacy/lead gen yelp api key`, and issue a new one only if the legacy script is still used (store it in an env var, never in git) | The key is in git history, so anyone with repo access, now or in the past, has it. Deleting the file (done on the branch) does **not** revoke it (SEC-07) | Yelp developer console shows the old key revoked |
| O2 | **Get legal advice on the bank-details exposure** (decision D1) | Operators' routing and account numbers were returned by a public API and, depending on live database policies, readable with the public browser key (SEC-03). There may be notification obligations | Written legal guidance on file |
| O3 | **Check whether the dangerous database policies are live.** In the Supabase SQL editor (read-only): `select tablename, policyname, roles, cmd, qual from pg_policies where schemaname='public' and qual='true' and roles @> '{public}';` and `select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not relrowsecurity;` | Tells us whether SEC-02/SEC-06 were exploitable in production, and therefore how urgent the migration and O2 are | Save the output (no customer data is shown) |
| O4 | **Review accounts that may have self-promoted.** Read-only: `select role, count(*) from profiles group by role;` then review every `admin`, `sales*`, `market_leader`, `director_of_sales`, `placement_partner`, `manufacturer_partner` account you don't recognise | Before the fix, anyone could sign up as admin or switch themselves to partner roles (SEC-01, SEC-09, SEC-10) | Each privileged account confirmed or demoted by an admin |
| O5 | **Confirm your own profile has `role = 'admin'`** | The hard-coded admin email list is kept for now but now needs a confirmed email. Once your profile role is `admin`, the list can be removed (SEC-11) | `select role from profiles where id = '<your user id>'` |
| O6 | **Purge the key from git history** (optional after O1) | Removes the old secret from history. Needs a force push that rewrites history, which is disruptive for anyone with a clone. Once the key is revoked (O1) this is housekeeping | — |
| O7 | Decide what to do with `legacy/leads.csv` (500 business contact rows committed to the repo) | Business contact data in source control. I left it in place because removing it is a data decision | — |

## Before deploy: Vercel environment variables

The fixed code **fails closed**: if a secret is missing, the job or webhook refuses to run instead of running unprotected.

| # | Variable | Used by | If missing after deploy |
|---|---|---|---|
| E1 | `CRON_SECRET` | All scheduled jobs (`/api/cron/*`, `/api/digest/send`). Vercel sends it automatically as `Authorization: Bearer …` when set | Every scheduled job returns 500 (reminders, reconciliation, invoice sweeps stop) |
| E2 | `PAYPAL_WEBHOOK_ID`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | PayPal webhook | PayPal events are refused with 500 and PayPal retries; pipeline payments aren't marked paid |
| E3 | `PANDADOC_WEBHOOK_SECRET` (must equal the shared key configured in PandaDoc) | E-sign webhook | E-sign completions refused |
| E4 | `DWOLLA_WEBHOOK_SECRET` | Dwolla payout webhook | Payout status updates refused |
| E5 | `QB_WEBHOOK_VERIFIER_TOKEN`, `QB_CLIENT_SECRET` | QuickBooks payment webhook and OAuth | Payment events refused; QuickBooks can't be reconnected |
| E6 | `OPS_ALERT_WEBHOOK_URL` (optional) | Error alerts (Slack/Teams incoming webhook or an error-tracker ingest URL) | Alerts go only to Vercel logs (still searchable for `[ops-alert]`) |

**PandaDoc check (E3):** confirm in PandaDoc's webhook settings that a shared key is configured and that signatures arrive as the `?signature=` query parameter. The fix assumes PandaDoc's documented scheme (hex HMAC-SHA256 of the raw body); if PandaDoc is set up differently, e-sign webhooks will be refused until this is aligned.

## Before deploy: database (in this order, on a preview branch first)

| # | Action | Notes |
|---|---|---|
| D1 | Apply `supabase/migrations/20261101000000_phase0a_rls_hardening.sql` | Drops the four PUBLIC policies; owner-only profile reads; privileged-column guard trigger; RLS on every table; revokes direct access to service-only tables. Run the verification queries at the bottom of the file |
| D2 | Apply `supabase/migrations/20261101000100_phase0a_safe_lead_merge.sql` | Until it is applied, the "merge duplicate leads" button returns a clear 503 instead of deleting anything |
| D3 | Apply `supabase/migrations/20261101000500_sec15_private_document_buckets.sql` **after** the code is deployed | Makes contract/order/candidate document buckets private. Old files in the public `documents` bucket stay reachable by exact link until you approve moving them (decision B5) |

## After deploy: verify

| # | Action |
|---|---|
| V1 | Re-run the O3 queries: expect no rows from either |
| V2 | Sign up a throwaway account choosing "Operator" and confirm it works. Then confirm in the database that a crafted `role: admin` signup produces `operator` (staff can use the API directly) |
| V3 | Reconnect QuickBooks from the admin page **while signed in as an admin**, and confirm the company name shown is your company |
| V4 | In Vercel → Cron Jobs, run one job manually and confirm 200 |
| V5 | Open a public operator profile (`/api/operators/<id>`) signed out and confirm no `payout_*` fields are present |
| V6 | Search Vercel runtime logs for `[ops-alert]` over the first 48 hours. Every entry is a real server error to triage. If you set `OPS_ALERT_WEBHOOK_URL`, confirm one test alert arrives (for example by temporarily calling a cron with a wrong secret on a preview deployment where `CRON_SECRET` is deliberately unset, which returns 500 and alerts) |

## Decisions the code raised (for you)

| # | Decision | Context |
|---|---|---|
| B1 | Should sales reps still be able to mark an order **paid / deposit paid by hand** (`POST /api/sales/orders/[id]/status`)? | Phase 0A blocks clients from writing money fields through the order edit API (admins can override with a reason, audited). The separate "mark paid" button for offline payments was left as-is so cheque/cash workflows aren't broken. Recommended: admin-only with a reason |
| B2 | Admin payout emails contain sellers' **full bank numbers** | Admins have no screen showing these details, so the email is how manual payouts get paid. Masking was tried and reverted so payouts don't break. Recommended next step: an admin-only payout details page, then mask the email |
| B3 | When to remove the hard-coded admin email list | After O5 |
| B4 | Locators get Lead Generator free **before** approval | Self-service locator signup is still allowed (pending approval), and the free tool isn't yet tied to approval. Fold into decision D6 |
| B5 | Move previously uploaded contracts, order documents and call lists out of the public `documents` bucket | They can no longer be listed after D3 but remain downloadable by anyone holding the exact link. Moving them means copying them to the private bucket and updating their records; nothing would be deleted without your approval |
| B6 | Tell admins that staff credential emails no longer contain passwords | Platform access now uses a one-time setup link; passwords for other systems must be shared directly |
