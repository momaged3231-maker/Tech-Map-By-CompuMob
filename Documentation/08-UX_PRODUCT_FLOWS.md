# UX & Product Flows

## 1. UX principles
- The interface should explain the infrastructure, not merely expose database forms.
- Show tenant and site context persistently.
- Make provenance visible: Documented, Observed, Simulated.
- Never imply a live status without a real observation source and timestamp.
- Use clear empty, loading, error, offline, conflict, and permission-denied states.
- Destructive actions require confirmation and explain impact.

## 2. Main navigation
1. Overview
2. Customers
3. Projects
4. Sites & Locations
5. Assets
6. Networks
7. Drawings & Topology
8. Work Orders / Maintenance
9. Activity & Audit
10. Reports
11. Tenant Settings / Members

Navigation visibility is convenience only; API authorization remains authoritative.

## 3. Core journeys
### Journey A: first tenant setup
Create tenant → configure profile → invite members → assign roles → create customer → create project → create site → build location hierarchy.

### Journey B: document an asset
Select tenant/customer/project/site → choose location → create asset → assign asset type → enter identifiers/specifications → add interfaces/IP assignments → attach supporting evidence → save → verify audit event.

### Journey C: document a network connection
Select endpoint A → select endpoint B → choose physical/logical relationship → enter port/interface details → add evidence/provenance → validate endpoint ownership and compatibility → save → inspect diagram.

### Journey D: site drawing
Open site → upload drawing → define page/sheet → place linked assets/annotations → draw relationships → save version → verify tenant-scoped access.

### Journey E: field work offline
Open authorized site while online → prepare approved offline dataset → lose connection → create/update allowed records → inspect pending queue → reconnect → sync → resolve conflicts → verify server state.

### Journey F: work order
Create work order → assign technician → link site/assets → record work and attachments → update status → close with outcome → audit history retained.

## 4. Required UI states
Every data screen must define loading, empty, populated, validation error, server error, forbidden, offline, stale data, and conflict states as applicable.

## 5. Diagram UX
- Distinguish physical links from logical links.
- Display port/interface endpoints where known.
- Provide filters by site, network, asset type, and provenance.
- Avoid false precision: unknown topology must be visibly unknown.
- Diagram changes must update canonical records only through explicit domain operations; visual-only annotations remain clearly marked.

## 6. Responsive and accessibility
Support desktop-first engineering workflows and usable tablet/mobile field workflows. Keyboard access, visible focus, semantic labels, contrast, and non-color-only status indicators are required.
