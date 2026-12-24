# Platform Audit: Executive Summary (sanitized)

**Scope:** a read-only diagnostic of the Vending Connector platform's code and configuration, completed December 2026. No production systems, data or dashboards were accessed. The detailed findings are held in restricted documentation.

## Overall assessment

Vending Connector is a broad platform that can already earn revenue: equipment sales, a location marketplace, a wholesale coffee program with operator-branded ordering, financing intake, a sales CRM with commissions, fulfilment workflows and payouts. Many individual modules are solid. The code builds and its unit tests pass. **A rewrite is not justified.**

**Weighted readiness score: 29 / 100 (critical deficiencies).** Three problems hold it back:

1. **Security and data protection were not at an operable level.** The audit found serious weaknesses in:
   - account permissions;
   - database access rules;
   - protection of financial and banking information;
   - verification of payment and integration events;
   - document privacy.

   These became Phase 0A. They are now **fixed in code** on the remediation branch but are **not yet deployed**. See PHASE-0A-REMEDIATION.md.
2. **One undifferentiated product.** Every account type shares one navigation, one dashboard and one role field. Coffee customers, locators, operators and suppliers aren't served as distinct customers.
3. **The front door works against sign-ups.** The public homepage, page access, signup length and the lack of analytics all reduce conversion, and none of it is measured.

## Scorecard (abridged)

| Area | Score / 100 |
|---|---|
| Access control | 15 |
| Data isolation | 20 |
| Account segmentation | 20 |
| Registration | 25 |
| Public website | 25 |
| Onboarding | 30 |
| Revenue optimisation | 30 |
| Analytics | 10 |
| Reliability | 35 |
| Technical architecture | 42 |

Phase 0A is expected to raise access control and data isolation to about 50–55 once it is deployed and verified.

## Recommended sequence

| Phase | Focus |
|---|---|
| 0A (this work) | Emergency security and business protection. **Code complete; awaiting deployment** |
| 1 | Foundations: reproducible database schema, typed database access, broader soft delete, end-to-end tests, analytics |
| 2 | Public site and a short, intent-aware registration |
| 3–5 | Account architecture (organizations, workspaces), workspace homes and onboarding |
| 6–7 | Checkout and agreement consolidation, cross-sell, funnel measurement, payout consolidation |

Later phases have not started. They need separate approval.

## Business decisions identified

- Legal review of the past exposure of banking information.
- The public access model.
- Consolidating location models.
- The workspace structure.
- The equipment fee policy.
- Locator verification timing.
- The future of several features: Lead Generator, Featured listings, the assistant, payroll, the coffee application, the secondary login provider.
- An analytics provider.

The Phase 0A-specific decisions are in PHASE-0A-OWNER-ACTIONS.md.
