# Handoff: TechMap by CompuMob

Written 2026-12-26, when the project changed hands. Ten minutes, and you should not have to
rediscover anything in here. Where a claim comes from the repository's own documentation rather
than something verified on the live system, it says so.

## Where it runs

- **Repository:** `github.com/momaged3231-maker/Tech-Map-By-CompuMob`, default branch `master`,
  merged by squash. The PR title becomes the commit subject.
- **Web (live):** https://tech-map-by-compumob-production.up.railway.app
- **API (live):** https://techmapapi-production.up.railway.app/api/v1 — `GET /health` (readiness
  with dependency checks) and `GET /health/live`.
- **Demo sign-in:** `demo@techmap.demo` / `TechMap-Demo-2026`. Viewer role: reads everything,
  changes nothing. It is public on purpose (it is in the README) and is not a secret.
  If it ever stops working, `docs/DEMO-ACCOUNT.md` says how to check the account and reset it.
- **Database:** Supabase project `gfcctsfgadsupekbkwfe`. A second Supabase project,
  `rcpfmsyfkuyupznqev` ("Techmap"), exists and is **out of bounds** — the owner's instruction.
- **Hosting:** Railway, two services (web and api), deploying on push to `master`. A Vercel
  project also watches the repo; it is not the live site (see traps).
- **Stack:** `apps/web` Next.js + TypeScript (a server-side BFF holds the Supabase session, the
  browser holds no key); `apps/api` NestJS, modular monolith, Strict Clean Architecture, verifies
  the Bearer token against the project JWKS and enforces a per-role permission matrix;
  `packages/contracts` and `packages/config`; PostgreSQL via Supabase with row-level security;
  `connector/` the Windows agent in C# / .NET 8.

## State right now (verified 2026-12-26 around 15:50Z)

- `master` is `810f436` ("Show the VLAN number and name on a subnet, and stop serving a deleted
  document"), PR #124, squash-merged.
- CI `verify` on that commit: **success** (run 51957331262, 13:58–14:00Z). Railway deployed both
  services successfully, and the fix is visible on the live site.
- **No open pull requests.** Working tree clean. Nothing is half-built: the last change is
  merged, deployed and checked on the running product.
- The *commit status* for `810f436` reads "failure". That is one Vercel deployment of a project
  called `tech-map-by-compu-mob` being rate limited, not the product failing. Read the `verify`
  check and the two Railway statuses, not the aggregate dot.

## What is built and working

Verified on the live site as a tenant admin on the demo tenant, unless marked otherwise.

- **Auth.** Server-side BFF sign-in (`HttpOnly`, `Secure`, `SameSite=Lax` cookie scoped to
  `/auth`, access token in browser memory only). Roles: tenant_owner, tenant_admin, it_manager,
  engineer, technician, viewer, auditor. Owner and admin must present a second factor (`aal2`)
  before the API answers anything tenant-scoped. MFA step-up asks for the code on a credential
  reveal and on a password change, and a refused step-up leaves the page usable.
- **Tenancy.** Customers, sites, locations, projects, members with roles and activate/deactivate.
- **Inventory.** Assets with categories and type-specific fields (NVR channels), interfaces with
  MAC addresses, IP addresses, provenance (documented / observed / simulated), and an asset
  history that puts the record, the scans and the alerts in one timeline.
- **Network.** Networks, segments/subnets, VLANs (the subnet row shows the number and the name a
  person gave it), address plan (used, reserved, conflicting, free), connections, diagrams.
- **Operations.** Alerts (a documented device that misses three consecutive scans, and devices
  seen but not documented), work with faults and visits (a fault closes with a visit, not with a
  status change), global search.
- **Documents.** Upload to a private Supabase bucket through the API, signed downloads, soft
  delete (archived, never removed), and the detail page now refuses a soft-deleted document.
- **Reports.** Site report, printable and exportable to PDF.
- **Discovery.** Per-site connector panel (scan consent, one-time enrollment codes, SNMP
  settings), a discovery-candidates review screen that accepts a candidate into the inventory
  through a database function, connector API endpoints (enroll, heartbeat, run report,
  observations), and the connector agent itself with a discovery ladder: ICMP/ARP sweep, TCP
  ports, mDNS, SSDP, WS-Discovery, ONVIF, SNMP identity, HTTP title, printer status, MAC vendor
  from a bundled OUI registry.
- **Audit.** Every change lands in the audit trail with who, what, on what, and when (UTC).

## Built but never proven

This is the honest list, and the first item is the big one.

1. **The discovery ladder has never run against a real device.** Every scan on record was
   produced by connector `1.0.0.0`, which predates the ladder. The build that carries it is
   `1.1.1` and has never been installed on a machine. Its merge rules, its evidence lines and
   the field dictionary it writes to the API are unproven in the field. Until a `1.1.1` agent
   reports a run, treat the ladder as written and tested in unit tests only.
2. **The MSI has never been installed by a person.** CI builds it on `windows-latest` and
   uploads the artifact; nobody has run `msiexec` on a real Windows box and watched the service
   start, enrol from the tray and scan.
3. **The Windows-only parts have never run outside CI:** the DPAPI token store, the Windows
   service host, the tray application.
4. **Enrichment on a real network.** No discovery candidate on record carries a name, a model or
   an evidence line — again because only the old agent has ever reported.

## Deliberately not built

- **A locations tree and a projects workspace.** Both screens exist and show their empty states;
  the tree and the workspace behind them do not exist.
- **Opening a fault by hand.** A fault comes from an alert ("Turn into a fault"). There is no
  form to record a fault nobody's scan found.
- **Offline mode.** `Documentation/07-OFFLINE_SYNC.md` is a specification, not code.
- **Notifications.** Nothing sends email or a message to a client or a technician.
- **Document versioning**, and **switching tenants** for one user.

## Known defects and rough edges

1. **Connections:** on two rows the ENDS column shows raw interface ids instead of asset and
   interface names. (Stated in the README; not fixed.)
2. **Candidate enrichment is empty everywhere** — a consequence of the old agent, not a UI bug.
3. **The demo tenant carries test residue**, left in place on purpose:
   - all five documents are soft-deleted, so the documents list is correctly empty;
   - two "Test record" fault/visit rows;
   - three connector tokens for Beach Annex, two never used since 2026-12-25;
   - an admin account `techmap.batch2.verified@example.com` with its audit entries, created for
     the screenshot work.
4. **Null heartbeat fields mean "old build".** `devices_identified` and `last_run_key` were added
   in `1.1.1`; on a `1.0.0.0` agent they are null, which is not the same as "no data".
5. **As of this writing** the Beach Annex connector has been silent since 2026-12-26 14:28Z
   (last scan 14:33Z, agent `1.0.0.0`, idle, no error). Either the machine is off or the service
   stopped reporting; the database cannot tell you which.

## Credentials, keys and accounts (names and locations, never values)

- **Supabase `gfcctsfgadsupekbkwfe`** — the live database. Keys: the publishable key (server-side
  BFF only), the service-role key (API only; needed for document storage), and the database
  password (the owner's password manager; `DATABASE_URL` is built from it).
- **Supabase `rcpfmsyfkuyupznqev`** — out of bounds. Do not read from it or write to it.
- **Railway** — two services (web, api). Environment variables live in the Railway dashboard, not
  in the repository: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `DATABASE_URL`, `API_BASE_URL`, `NEXT_PUBLIC_API_BASE_URL`, `CORS_ORIGINS`, and the
  `DOCUMENT_*` limits. `.env.example` lists them all with their meaning.
- **Vercel** — a project `tech-map-by-compu-mob` is connected to the repo (see traps).
- **GitHub** — no token in the repository. A personal access token with repo write sits in the
  `origin` remote URL of a working copy, not in git history; it cannot read Actions or checks, so
  CI has to be read in a browser. Rotate it if a working copy leaves the machine.
- **Demo sign-in** — `demo@techmap.demo` / `TechMap-Demo-2026`, viewer, public by design.
- **Screenshot/QA admin** — `techmap.batch2.verified@example.com`, tenant admin on the demo
  tenant.
- **Connector tokens** — rows in `connector_tokens`, stored as hashes; the value is shown once at
  enrollment. Enrollment codes are one-time and issued from the connector panel. On the machine,
  the site token is kept through DPAPI.

## The traps

Each of these cost hours. Do not repeat them.

1. **The provenance guard.** A trigger (`provenance_guard()`, migration `20261223140000`) refuses
   any insert or update from the app's `authenticated` role that sets `provenance` to anything
   other than `documented`, on assets, network_interfaces, interface_addresses and documents.
   That is deliberate: the app may only record what a person documented. The one sanctioned way
   to write observed facts is the `security definer` function `accept_discovery_candidate()`,
   which runs as its owner so the guard sees the owner. If you add a path that writes observed
   data, it has to go through a function like that, not through the API's database role.
2. **The installer version bug.** `Directory.Build.props` kept `Version` at its default
   `1.0.0.0` for every build ever made, and the MSI's `ProductVersion` defaulted to `1.0.0`. So
   two different binaries were indistinguishable on disk and on the wire, and installing a new
   build over an old one with the same version is a *repair*: the old binary stayed and the new
   one never ran. Fixed by setting `Version` to `1.1.1` and giving the MSI
   `MajorUpgrade AllowSameVersionUpgrades="yes"`. The durable fix — CI stamping the run number
   into the version — is **not** done; until it is, bump `Version` by hand for every build you
   hand to a person.
3. **CI is not one check, and it is not a required check.** `ci.yml` (`verify`) is the Node
   pipeline; `connector.yml` builds the C# on Windows and only runs when `connector/**` changes.
   Branch protection does not require the connector job, so GitHub will happily merge a red
   connector build. Read the job for the commit you merged — never report "built" because the
   merge button was green.
4. **The trigger on `discovery_candidates`.** It was given `set_updated_at` by copy-paste from the
   tenancy tables, but the table has no `updated_at` column, so every `INSERT ... ON CONFLICT`
   on it threw `record "new" has no field "updated_at"`. A run report containing device
   observations therefore rolled back as a whole, went back to the spool and was retried for
   hours while the API answered 500 and told nobody why. Batches with no device observations
   landed, which is why it looked intermittent. The trigger was dropped (migration
   `20261225204500`). The same fault had already been fixed once on another table
   (`20261225010000`) — check any new table for a trigger that assumes `updated_at`.
5. **Merging does not run migrations.** The deploy builds and restarts; it does not apply SQL. If
   your change has a migration, apply it to the live database yourself, then deploy.
6. **Squash merges make the branch list useless.** `git branch -r --no-merged master` lists a
   pile of branches whose work is already in `master`, because a squash merge never makes the
   branch tip an ancestor. The open-PR list is the record of what is unfinished, not the branch
   list.
7. **A deleted document is a soft delete.** `GET /documents/:id` must check `deleted_at`. It did
   not, so a document the list correctly hid was still served by its URL. The list was never
   broken: five rows existed and all five were deleted, which is what "no documents" looked like.
   When a list looks wrong, read the table before the view.
8. **A red Vercel status does not mean a broken deploy.** Vercel's `tech-map-by-compu-mob`
   project fails on rate limits and turns the commit status red while Railway — the actual host —
   succeeds. Decide whether that Vercel project is wanted, or remove the integration so it stops
   lying about the commit.

## How to change it safely

- Run the same pipeline locally before pushing: `npm ci`, `npm run typecheck`, `npm run lint`,
  `npm run build`, `npm test`, `npm run test:contracts`, `npm run test:web`,
  `npm run test:api:e2e`, `npm run test:db`, `npm run test:db:migrations`,
  `npm run test:integration:web-api`. CI runs exactly these plus `npm audit --audit-level=high`.
- Open a PR, wait for `verify` (and `connector.yml` if you touched `connector/`) to conclude, read
  the job, then squash-merge.
- Smoke the change on the deployed site as a tenant admin on the demo tenant. The demo viewer
  cannot exercise a write path, and a mock proves nothing about auth or headers.
- If the change touches the send path, the owner wants to see it before it merges.

## Open questions nobody has answered

- The two "Test record" fault/visit rows in the demo tenant: keep as demo data, or remove?
- Should a fault be openable by hand from `/work`, for the fault no scan found?
- Is the Vercel project wanted, or should the integration be removed?
