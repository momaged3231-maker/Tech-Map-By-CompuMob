# Coding Agent Playbook — TechMap

## Role
Act as a senior engineer implementing an approved product specification. The documentation pack is the source of truth after approval.

## Non-negotiable rules
1. Read the relevant specification and requirement IDs before coding.
2. Do not invent product behavior or silently expand scope.
3. Do not change approved architecture/security/tenancy decisions without a written proposal and explicit approval.
4. Never treat UI hiding as authorization.
5. Never expose service-role secrets to the browser.
6. Never assume an IP means a device is online.
7. Never merge Documented, Observed, and Simulated states.
8. Never auto-accept discovered candidates.
9. Never store customer device administrator passwords in the initial release.
10. Never modify production data, run destructive SQL, repair migration history, or deploy a material change without the required explicit approval.

## Implementation method
Work in vertical slices:
1. Identify requirement IDs and acceptance criteria.
2. Inspect existing code and reuse sound components.
3. Define/update API contract and domain rules.
4. Implement database changes with constraints and tenant controls.
5. Implement server-side use cases and authorization.
6. Implement UI and all relevant states.
7. Add unit/integration/E2E/security tests.
8. Run tests in isolated environments.
9. Commit a coherent slice and provide evidence.

## Before each batch
State:
- exact scope and requirement IDs;
- files/modules expected to change;
- migrations and risk;
- tests to run;
- explicit exclusions.

## Completion report
Include:
- commit SHA and branch;
- files changed;
- requirement IDs completed;
- tests/commands and exact results;
- environment used;
- security/tenant tests;
- screenshots/logs or reproducible evidence;
- known gaps and risks;
- next recommended batch.

## Stop and ask approval
Stop before material changes to tenancy model, auth/session model, permissions, production schema/data, destructive operations, external integrations, collector trust model, or product scope. Explain impact and options; do not proceed on assumed consent.

## Token and time efficiency
Avoid repeated repository exploration. Maintain a concise implementation ledger. Do not claim completion based on compilation alone. Prefer small complete slices over broad speculative rewrites.
