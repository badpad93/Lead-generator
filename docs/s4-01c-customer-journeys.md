# S4-01C — Guided onboarding and personalized customer journeys

Customers tell us what they want to accomplish (ten goals), and the
dashboard turns that into a short, honest checklist per goal with a single
recommended next step. Progress comes from the customer's own records;
customers can only mark informational steps themselves. Goals never grant
a role, approval, capability or entitlement.

## Architecture

| Concern | Module |
| --- | --- |
| Goal catalogue (approved copy, legacy interest mapping) | `src/lib/journeys/goals.ts` |
| Journey definitions A–J (data) | `src/lib/journeys/catalog*.ts`, `stepLibrary.ts` |
| Evidence collection (server, owner-scoped, parallel) | `src/lib/journeys/server/evidenceLoader.ts`, `evidenceMappers.ts` |
| Completion and progress (pure) | `src/lib/journeys/progress.ts` |
| Goal resolution / intent recognition (pure) | `src/lib/journeys/inference.ts` |
| Next action (pure, rules-based) | `src/lib/journeys/recommend.ts` |
| Opportunities (goal → public preview categories) | `src/lib/journeys/opportunities.ts` |
| Preferences reducer + request parsing (pure) | `src/lib/journeys/preferences.ts` |
| Preferences storage (optimistic concurrency) | `src/lib/journeys/server/preferencesStore.ts` |
| Dashboard / CRM assembly | `src/lib/journeys/guide.ts`, `server/guideData.ts` |

The dashboard (`GET /api/account/home` → `guide`) and the CRM
(`GET /api/sales/leads/[id]/customer-goals`) both call `buildGuide`, so
they always show the same numbers.

## Progress method

`percent = round(completed applicable steps ÷ applicable steps × 100)`,
0 when there are no applicable steps. Skipped optional steps and steps that
do not apply to the customer (for example, the lender-document step when the
team has not requested one) are excluded from both counts. Locked steps
(waiting on an approval) stay counted. A step whose records could not be
loaded is shown as "Status unavailable right now" and is never completed.
Progress describes activity only and never implies eligibility or approval.

## Persistence

Table `public.customer_journey_preferences` (one row per account, PK
`user_id` → `profiles.id` on delete cascade): active goals (ordered),
optional primary goal, retired goals (history), customer-marked milestones,
skipped optional steps, checklist dismissal, "Skip for Now", and a
`version` column for optimistic concurrency. RLS: owners may read their own
row; all writes go through `POST /api/account/journey` (service role,
validated by the reducer). `user_metadata.onboarding_completed_at` /
`onboarding_skipped_at` are still set so the optional welcome step is not
offered again; they control no access.

Customers who answered the Sprint 2 question keep their answers: until they
save goals, `user_metadata.interests` is mapped to goals on read.

## Deployment order (owner action)

1. Review and apply `supabase/migrations/20261229000000_s4_01c_customer_journey_preferences.sql`
   to production (additive and idempotent; no backfill needed).
2. Merge and deploy the application.

The migration should run **before** the deploy. If the app is deployed
first, it keeps working: dashboards read the Sprint 2 interests and show
suggested journeys, but saving goals returns a 503 ("temporarily
unavailable") until the table exists.

Local verification (throwaway Postgres, synthetic rows only):

```bash
PGBIN=/usr/lib/postgresql/16/bin scripts/s4-01c/verify-journey-migration.sh
```

## Rollback

1. Revert the application deploy (previous build). The previous build does
   not read the table.
2. Optionally drop the table (this discards saved goals and checklist
   preferences; no other object depends on it):

```sql
DROP TABLE IF EXISTS public.customer_journey_preferences;
DROP FUNCTION IF EXISTS public.customer_journey_preferences_touch();
```

No access policy is relaxed by either step.

## Behaviour change from Sprint 2

The first `/welcome` answer used to move a brand-new account's role (for
example to a pending locator, which also alerted the team). Choosing goals
no longer changes the role or starts any application. Explicit paths are
unchanged: the account type chosen at signup, the account-type setting on
the profile page, `/placement/onboarding`, `/manufacturer/apply`,
`/coffee/apply` and the other existing application forms.
