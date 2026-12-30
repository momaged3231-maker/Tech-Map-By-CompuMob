# TechMap by Compu Mob

TechMap documents the networks Compu Mob installs and supports: customers, their
sites, the assets on each site, the interfaces and IP addresses on each asset, the
networks and VLANs those addresses sit in, the cables between devices, and the
diagrams and documents that go with them. Every screen reads from one tenant, and
every change lands in an audit trail.

Live: **https://tech-map-by-compumob-production.up.railway.app**

## Try it

The live site is seeded with demo data so the screens can be judged with real
records in them.

- Sign-in: https://tech-map-by-compumob-production.up.railway.app/signin
- Email: `demo@techmap.demo`
- Password: `TechMap-Demo-2026`
- Role: viewer. The demo account reads everything and changes nothing; this
  password is meant to be public, so treat it as a demo credential and not a secret.

The demo tenant holds three customers:

- **Mirage Bay Resort** (a hotel): two sites, Main Building and Beach Annex; five
  assets (a core switch, an edge router, a lobby access point, an annex switch and
  an annex firewall); eight interfaces with MAC addresses; seven IP addresses; a LAN,
  a segment and a VLAN on each site; four documented connections; two diagrams.
- **Cairo Fresh Markets**: a second customer, so the lists show more than one row.
- **Compu Mob**: a third customer, added 27 Dec 2026.

## Screens

**Customers.** Every customer in the tenant; open one to see its sites and assets.

![Customers list](docs/screenshots/01-customers.png)

**Customer detail.** One customer, its sites, and the assets on each site.

![Customer detail](docs/screenshots/02-customer-detail.png)

**Asset detail.** One asset with its interfaces, their MAC addresses, and the IP
addresses on each interface.

![Asset detail](docs/screenshots/03-asset-detail.png)

**Search.** The header search box, here given an IP address, showing what it
matches.

![Search results for an IP address](docs/screenshots/04-search.png)

**Connector panel.** Per site: whether the client has allowed discovery, the
one-time enrollment code for the connector, and the SNMP v2c switch for the tenant.

![Connector panel for a site](docs/screenshots/05-connector.png)

**Assets.** The assets of a site with tag, status and provenance, plus CSV import.

![Assets list](docs/screenshots/06-assets.png)

## What is not finished

Stated plainly, because a demo that hides its gaps is worse than one that names them:

- **Locations, Documents and Projects** open on an empty state. There is no location
  tree, no project workspace and no document in the demo tenant, so those screens
  show their empty states rather than data.
- **Connections** lists four connections; on two of them the ENDS column shows raw
  interface IDs instead of asset and interface names.
- **Discovery is documented, not running.** The connector panel records whether a
  site may be scanned and issues enrollment codes; no collector runs against the demo
  sites. Every record in the demo tenant is provenance `documented`, and no device is
  marked observed or online.

## How it is built

Monorepo (ADR-P0-009):

- `apps/web`: Next.js + TypeScript. The browser never holds a Supabase key. A small
  BFF (`apps/web/app/auth/*`) signs in server-side, keeps the refresh token in an
  `HttpOnly`, `Secure`, `SameSite=Lax` cookie scoped to `/auth`, and hands the access
  token to browser memory only.
- `apps/api`: NestJS + TypeScript REST API, modular monolith with Strict Clean
  Architecture. It verifies the Bearer token against the project JWKS, resolves the
  caller's tenant from their memberships, and enforces a per-role permission matrix.
- `packages/*`: shared contracts and configuration.
- `infrastructure/supabase`: PostgreSQL schema, row-level security policies, and the
  storage bucket definition.

Roles are tenant-scoped: tenant_owner, tenant_admin, it_manager, engineer,
technician, viewer, auditor. Owner and admin must present a second factor (`aal2`)
before the API answers anything tenant-scoped; the other roles read at `aal1`. No
role deletes a record: records are archived, never removed.

### Run it locally

Prerequisites: Node.js >= 20, npm.

```bash
npm ci

# API (standalone); builds shared packages first:
npm run dev:api        # http://localhost:3001/api/v1/health · docs at /api/docs

# Web:
npm run dev:web        # http://localhost:3000
```

```bash
npm run typecheck
npm run lint
npm test
npm run test:api:e2e
npm run build
```

Health: `GET /api/v1/health` (readiness, with dependency checks and uptime) and
`GET /api/v1/health/live` (liveness). Every response carries `meta.requestId`, also
returned as the `x-request-id` header.
