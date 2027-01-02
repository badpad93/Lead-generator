# Coffee supply version 5: $500 per brewer each month

Owner approved $500 per brewer per month for **new** agreements, January 1, 2027 ET. Existing signed terms and captured snapshots remain unchanged. The approval does not authorize automatic production migration or deployment.

At discovery production had v3 active ($1,000 per machine/month), no v4, while the checkout advertised $360. Staging had no coffee templates. The historical v4 migration is superseded for production; do not run it as part of this release.

## Review and rollout

1. Verify fresh main and template state in the intended **staging** project. Apply v5 in a synthetic test database first, then staging only with owner approval. Verify the exact template body, one active coffee template, rerun no-op, existing inactive matching v5 activated, conflicting v5 refuses safely, and previous templates/signed snapshot bytes unchanged.
2. Test new standalone signing and smart cooler optional coffee checkout against staged v5, and existing signed/pending agreements with older templates. Test a non-coffee checkout, old form version and absent template: no coffee purchase or QuickBooks invoice on stale or unavailable terms. Review the actual generated PDF and acknowledgment labels against its captured agreement. All payment/provider actions mocked.
3. After acceptance and owner approval, merge/deploy the compatible app, then apply only the approved v5 migration to production under coordinated rollout. Until v5 is active, new coffee add-on and standalone signing are intentionally blocked rather than accepting inconsistent terms. The new combined-order capture also fails closed if v5 isn't active. Existing signed and captured agreements retain their terms and historical access; machine-only checkout is unaffected.
4. Verify production active version/read-only content, a public coffee agreement response and checkout display. Do not submit a real purchase, sign for a customer, alter prior terms, trigger new invoices, or re-send historical agreement emails.
5. A rollback must coordinate both app and active template with owner/legal review. Do not deactivate, overwrite, delete or re-sign an already executed agreement to roll back a price. If the app or template is not aligned, hold new coffee signing until corrected.

The new checkout server change adds only a read-only template/version gate before existing order and invoice work; the synthetic route test proves the old/stale/version-missing paths make no purchase or provider calls and normal invoice lines remain unchanged. Request review of the changed payment-route blob together with this candidate.

Unsigned, unissued older combined-order drafts must be reviewed and regenerated with v5 before first sending/signing. If a draft link was manually shared, coordinate a reviewed reissue with the customer; do not silently alter their terms. Issued or executed snapshots are not rewritten by this rollout.

Verify a newer neutral draft cannot mask an existing signed or pending coffee agreement in the customer view, executed PDF, or ordering guard. A real later correction, decline, revocation or supersession remains authoritative; never recover an older approval around that state.
An explicitly declined or revoked agreement is not automatically reopened by a template version change; require staff review before new signing.
