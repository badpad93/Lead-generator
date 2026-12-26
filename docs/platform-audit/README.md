# Platform audit: public, sanitized record

This repository is **public**. The documents here are deliberately sanitized. They describe the business areas affected, the status of each fix and the actions still outstanding. They do **not** contain endpoint or table names, exploitation steps, credentials or customer data.

| Document | Contents |
|---|---|
| [PLATFORM-AUDIT-SUMMARY.md](PLATFORM-AUDIT-SUMMARY.md) | Executive summary of the platform audit |
| [PHASE-0A-REMEDIATION.md](PHASE-0A-REMEDIATION.md) | Phase 0A status matrix for all 23 issue IDs, with an owner summary |
| [PHASE-0A-TEST-RESULTS.md](PHASE-0A-TEST-RESULTS.md) | Original vs final checks and test counts; local verification evidence |
| [PHASE-0A-OWNER-ACTIONS.md](PHASE-0A-OWNER-ACTIONS.md) | Actions and decisions that need the owner or a production administrator |
| [PHASE-0A-DEPLOYMENT-PLAN.md](PHASE-0A-DEPLOYMENT-PLAN.md) | Staged deployment plan, urgent containment and rollback |
| [PHASE-0B-EXECUTIVE-SUMMARY.md](PHASE-0B-EXECUTIVE-SUMMARY.md) | Phase 0B summary: release state by milestone, B1–B4, decision |
| [PHASE-0B-TEST-RESULTS.md](PHASE-0B-TEST-RESULTS.md) | Phase 0B verification results and new regression tests |
| [PHASE-0B-RELEASE-READINESS.md](PHASE-0B-RELEASE-READINESS.md) | Production reconciliation, admin checklist, migration decision table, workflow status, repository visibility |
| [PHASE-0B-CUSTOMER-IMPACT.md](PHASE-0B-CUSTOMER-IMPACT.md) | Impact of B1–B4 by group, mitigations, internal message drafts (not sent) |
| [PHASE-0B-PR-DRAFT.md](PHASE-0B-PR-DRAFT.md) | Phase 0B pull request description |
| [PHASE-0B-SIGNOFF.md](PHASE-0B-SIGNOFF.md) | Production verification and owner sign-off sheet |

## Restricted documentation

The detailed technical audit is kept **outside this repository**:
- 18 audit documents, the issue register, screenshots and the combined audit;
- the detailed Phase 0A remediation report and verification queries;
- the credential exposure inventory;
- the Phase 0B production reconciliation runbook, read-only database check and owner action center.

The owner holds it in a restricted location (see PHASE-0A-OWNER-ACTIONS.md, item U2). Never commit it here. The `/.restricted/` folder is git-ignored for local working copies.
