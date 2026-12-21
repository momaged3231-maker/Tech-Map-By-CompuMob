# TechMap — Documentation Pack v1.0
**Product:** TechMap by Compu Mob  
**Status:** Foundational baseline — proposed consolidated source of truth  
**Date:** 21 December 2026

## Purpose
This pack establishes the product, architecture, data, security, UX, delivery, and operational specifications required to build TechMap consistently. It is written from the decisions recoverable from prior project discussions and explicit product direction. It does not assume that any old repository files remain available.

## Document map
- `01-PRODUCT_CHARTER.md` — product vision, users, value, principles, scope boundaries.
- `02-PRD.md` — functional requirements and acceptance criteria.
- `03-ARCHITECTURE.md` — logical architecture, deployment models, technology boundaries.
- `04-DATA_MODEL.md` — domain model, entities, relationships, invariants.
- `05-SECURITY_RBAC.md` — tenancy, authorization, threat controls, audit.
- `06-API_CONTRACT.md` — API conventions and core resource contracts.
- `07-OFFLINE_SYNC.md` — PWA, local storage, outbox, idempotency, conflict handling.
- `08-UX_PRODUCT_FLOWS.md` — navigation, screens, user journeys, states.
- `09-TEST_STRATEGY.md` — verification strategy and release gates.
- `10-DELIVERY_ROADMAP.md` — phases, dependencies, definition of done.
- `11-OPERATIONS_RELEASE.md` — environments, migrations, deployment, recovery.
- `12-ADR_REGISTER.md` — recorded architectural decisions and open decisions.
- `13-AGENT_PLAYBOOK.md` — binding instructions for coding agents.
- `14-REQUIREMENTS_TRACEABILITY.md` — requirement IDs and evidence expectations.
- `15-GLOSSARY.md` — shared domain language.

## Authority and precedence
1. Explicit user-approved product decisions.
2. This documentation pack after the user approves it.
3. Implementation details that demonstrably satisfy the approved requirements.
4. Agent assumptions (never authoritative).

Where prior discussions contain different maturity levels, the pack separates Pilot/MVP from future roadmap rather than silently expanding the release scope.

## Important status
This is a complete initial specification baseline, not evidence that software has been implemented or tested. Items marked **OPEN** require a documented decision before the affected implementation begins. Do not fabricate missing business rules.

## Change control
Any material change to product scope, tenancy model, security boundaries, data ownership, sync semantics, deployment model, or production operations requires:
- a written change proposal;
- impact analysis;
- updated ADR and affected specifications;
- explicit user approval before implementation.

Routine implementation within approved requirements does not require repeated approval.
