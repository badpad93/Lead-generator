# Apex outreach: owner configuration checklist

Everything stays off until the last step. Never paste a secret into GitHub,
chat or this file. Nothing below has been done for you.

## What is built, and what is not

| Part | State |
|---|---|
| Three approved emails, file checks, safe send wrapper | In `main`, not called by anything |
| Calendly webhook, booking records, private file loading | This branch |
| Email queue and worker, unsubscribe, signup trigger, permission record | Not in this branch |
| Matching bookings to accounts, confirmation trigger, call outcomes | Not built |

Steps 1 to 7 can be done now or while the rest is built. Do not do step 9
until the "not built" rows are finished.

## Deployment order

1. **Files.** The repository is public, so do not commit them.
   - Run `node scripts/outreach/pin-assets.mjs <folder>` on the approved
     signature, booklet and VendEra sheet.
   - Put the printed `bytes` and `sha256` values in
     `src/lib/outreach/assets.ts` by pull request.
   - After step 4, upload each file to the printed path in the private
     `outreach-assets` bucket: [Supabase Storage](https://supabase.com/dashboard/project/_/storage/buckets).
2. **Bank application (on hold).** Get the current blank form from the lender
   in writing. The supplied copy differs from the repository copy and already
   answers the broker compensation question. Only the next-steps email is
   blocked. To release it, pin the confirmed file and remove `hold` in
   `assets.ts`.
3. **Sending domain.** Add `apexaivending.com` at
   [Resend Domains](https://resend.com/domains), then add only the records it
   shows at the domain's DNS host. On 1 January 2027 public DNS named Vercel as
   that host ([Vercel Domains](https://vercel.com/dashboard/domains)). Do not
   change the root MX records: they deliver replies to Outlook. Keep the
   existing DMARC record.
4. **Migrations.** Staging first, then production, in the
   [Supabase SQL editor](https://supabase.com/dashboard/project/_/sql/new):
   - `supabase/migrations/20270102000000_outreach_calendly_bookings.sql`
   - the email queue migration, when its own branch is ready (either order)
5. **Calendly account.** At
   [Calendly API and webhooks](https://calendly.com/integrations/api_webhooks),
   create a personal access token for setup with `users:read`,
   `event_types:read`, `scheduled_events:read` and `webhooks:write`. Use it to
   read your user URI (`GET https://api.calendly.com/users/me`) and the event
   type URI (`GET https://api.calendly.com/event_types?user=<user URI>`).
6. **Settings.** In Vercel, project `lead-generator`, Settings, Environment
   Variables ([dashboard](https://vercel.com/dashboard)). Production only.

   | Name | Secret | Value |
   |---|---|---|
   | `CALENDLY_WEBHOOK_SIGNING_KEY` | Yes | Output of `openssl rand -hex 32` |
   | `CALENDLY_USER_URI` | No | `https://api.calendly.com/users/...` |
   | `CALENDLY_EVENT_TYPES` | No | `either=https://api.calendly.com/event_types/...` |
   | `APEX_OUTREACH_FROM` | No | `James Padden <james@apexaivending.com>` |
   | `APEX_OUTREACH_POSTAL_ADDRESS` | No | Confirmed Apex mailing address |
   | `APEX_OUTREACH_ENABLED` | No | Leave unset |

   In `CALENDLY_EVENT_TYPES`, `either` means the one link serves both calls. A
   separate strategy link can be added later as `,strategy=<URI>`.
   `APEX_OUTREACH_TEST_RECIPIENTS` belongs in Preview only, with your test inbox.
7. **Deploy, then create the webhook.** The address cannot be edited later, and
   Calendly disables a webhook after 24 hours of failures, so deploy first.
   Create it with `POST https://api.calendly.com/webhook_subscriptions`:

   | Field | Value |
   |---|---|
   | `url` | `https://vendingconnector.com/api/webhooks/calendly` |
   | `events` | `["invitee.created", "invitee.canceled"]` |
   | `scope` | `user` |
   | `user` | The same URI as `CALENDLY_USER_URI` |
   | `organization` | `current_organization` from `/users/me` |
   | `signing_key` | The same value as `CALENDLY_WEBHOOK_SIGNING_KEY` |

   Then revoke the setup token. Nothing in this branch uses a Calendly token.
8. **Check it.** Book and cancel a test meeting with your own address. In
   Supabase, `outreach_bookings` should show one row, `canceled`. No email is
   sent by this step.
9. **Pilot, then rollout.** Only when the queue, unsubscribe and permission
   parts are live: test inbox first, then a small group. Turn off the existing
   dot welcome only after that is verified.

## Turning it off

- Sending: unset `APEX_OUTREACH_ENABLED` and redeploy.
- Calendly: delete the webhook subscription. Booking rows can stay.

## Decisions still needed

Welcome-email permission wording, the old welcome's "Schedule a Call" box, the
footer and unsubscribe wording, whether confirmations carry an unsubscribe
link, the no-show email, the signature phone number, and the list of people
already contacted or opted out.
