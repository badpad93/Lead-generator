# Platform audit: public, sanitized record

This repository is **public**. The documents here are deliberately sanitized. They describe the business areas affected, the status of each fix and the actions still outstanding. They do **not** contain endpoint or table names, exploitation steps, credentials or customer data.

| Document | Contents |
|---|---|
| [PLATFORM-AUDIT-SUMMARY.md](PLATFORM-AUDIT-SUMMARY.md) | Executive summary of the platform audit |
| [PHASE-0A-REMEDIATION.md](PHASE-0A-REMEDIATION.md) | Phase 0A status matrix for all 23 issue IDs, with an owner summary |
| [PHASE-0A-TEST-RESULTS.md](PHASE-0A-TEST-RESULTS.md) | Original vs final checks and test counts; local verification evidence |
| [PHASE-0A-OWNER-ACTIONS.md](PHASE-0A-OWNER-ACTIONS.md) | Actions and decisions that need the owner or a production administrator |
| [PHASE-0A-DEPLOYMENT-PLAN.md](PHASE-0A-DEPLOYMENT-PLAN.md) | Staged deployment plan, urgent containment and rollback |

## Restricted documentation

The detailed technical audit is kept **outside this repository**:
- 18 audit documents, the issue register, screenshots and the combined audit;
- the detailed Phase 0A remediation report and verification queries;
- the credential exposure inventory.

The owner holds it in a restricted location (see PHASE-0A-OWNER-ACTIONS.md, item U2). Never commit it here. The `/.restricted/` folder is git-ignored for local working copies.
