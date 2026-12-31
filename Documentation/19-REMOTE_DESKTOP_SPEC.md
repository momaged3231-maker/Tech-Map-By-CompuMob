# 19 — Remote desktop, phase 1

Status: **built behind a flag, not switched on anywhere.** No MeshCentral server exists yet,
so nothing in this document has been run against a live one. What has been checked is listed
in §7; what has not is listed there too, and that list is the honest part of this page.

Related: `05-SECURITY_RBAC.md` (the role matrix this extends), `06-API_CONTRACT.md`,
`11-OPERATIONS_RELEASE.md`, `16-DISCOVERY_CONNECTOR_SPEC.md` (the agent already running on a
client's network), `17-ROUTER_MANAGEMENT_SPEC.md` (the sibling control feature).

---

## 1. What this is for

Mo asked for two things on 31 December 2026, and they are not the same feature:

1. **Remote desktop**: see and control a Windows machine on a client's network from the web
   app, with the mouse and the keyboard.
2. **Remote control of network devices**: rename a device, change the Wi-Fi name or password,
   reboot a router, from the web app.

This document is the first one. The second already has a home: `17-ROUTER_MANAGEMENT_SPEC.md`
and the `router-management` module that queues those commands.

The decision behind the build, taken after the research in `files.instinct.com/r10wvg2plwo0`:
**do not write a remote desktop engine.** MeshCentral is Apache-2.0, embeds in another site by
design (`allowFraming` and `allowLoginToken`), and runs a Windows agent with full control. The
work here is the part MeshCentral does not do: who may open a window, on whose machine, and
what is recorded afterwards.

## 2. The shape of it

```
browser ──▶ TechMap web (/remote/<sessionId>)  ──▶ API: POST /v1/remote-desktop/sessions
                    │                                     │  role + tenant + flag
                    │                                     │  row in remote_sessions
                    │                                     │  audit: remote.session.started
                    ▼                                     ▼
            iframe ──▶ MeshCentral  ◀── agent on the Windows PC (setup script)
                            │
                            └── MeshCentral Router on the connector machine ──▶ RDP to the
                                rest of the client's network
```

Four pieces, and each one is a file group rather than a paragraph:

| Piece | Where |
| --- | --- |
| Session record, permissions, audit | `apps/api/src/modules/remote-desktop/` |
| The screen with the window in it | `apps/web/app/(product)/remote/[sessionId]/page.tsx` |
| The Remote button | `apps/web/app/(product)/assets/page.tsx` |
| MeshCentral and the tunnel on the PC | `scripts/remote-desktop/install-meshcentral.ps1` |

## 3. The flag

`REMOTE_DESKTOP_ENABLED` on the API. Anything other than `true` means every endpoint answers
503 with `REMOTE_DESKTOP_DISABLED`, and the web app draws no button, because it asks the API
rather than deciding for itself (`GET /v1/remote-desktop/config`).

Off is the default in the code. A deployment that has not been set up for this behaves exactly
as it did before the module existed, which is what makes merging it before Mo's PC is ready a
safe thing to do.

The second value is `MESHCENTRAL_URL` — the base address the iframe loads, for example
`https://remote.example.com`. With the flag on and this unset, the endpoints answer
`REMOTE_DESKTOP_NOT_CONFIGURED` rather than opening a window onto nothing.

## 4. Who may open a session

`remote` is a new resource in the permission matrix (`apps/api/src/auth/permissions.ts`):
`tenant_owner` and `tenant_admin` only, for read and create. An engineer documenting the
network does not get a window into a client's machine by default; if that turns out to be too
tight in the field, it is one line in that matrix, and it is a decision to take deliberately.

Three checks stack, and all three are needed:

1. **Role** — `assertCan(role, 'remote', 'create')`.
2. **Tenant** — the asset is looked up as `where id = $1 and tenant_id = $2`, and the session
   row is written in the tenant the caller proved they belong to. A session cannot be opened
   for a company the caller is not a member of, and row level security refuses it a second
   time if the first check were ever wrong.
3. **Ownership of the session** — reading or ending a session needs to be the person who
   opened it, or an owner/admin.

## 5. What is recorded

Every start and every end writes an `audit_events` row in the same transaction as the session
row, so the trail cannot show a session that started and forget that it stopped:

- `remote.session.started` — which asset, which site, when it expires
- `remote.session.ended` — the reason, and how many minutes it ran
- `remote.session.expired` — written when a session is found past its limit on read

A session is usable for eight hours and no longer (`REMOTE_SESSION_HOURS`). Expiry is enforced
on read as well as on the way in, so a browser left open on a laptop in a car does not stay a
way into a client's network until somebody notices.

Nothing secret is stored: no MeshCentral token, no credential, no password. The address the
iframe loads is built per request from the server's own configuration.

## 6. The PC: one script

`scripts/remote-desktop/install-meshcentral.ps1`, run once in an Administrator PowerShell.
It installs Node LTS, MeshCentral (as a Windows service on `localhost:8080`), Cloudflare
Tunnel, and prints the two values to paste into the API's environment. It asks one question:
whether the domain is already on Cloudflare (a stable named tunnel) or not (a free quick
tunnel, whose address changes when the PC restarts).

Nothing is exposed directly: MeshCentral listens on localhost, the tunnel is the only way in,
and no router port forwarding is needed.

The tunnel's hostname is also the browser's origin, and it never matches the certificate name
MeshCentral made for itself, so MeshCentral refuses every websocket with "Invalid origin in HTTP
request, click to reconnect". The script writes `allowedorigin: true` on the default domain for
that reason (`webserver.js`, `CheckWebServerOriginName`: `if (domain.allowedorigin === true)
return true`). A quick tunnel's address changes on every restart, so `true` is the only workable
value there. A named tunnel on a domain Mo owns has a fixed hostname, and then `allowedorigin`
can be pinned to that one hostname (an array of hostnames is also accepted) instead of `true`,
which keeps the check meaningful.

`scripts/remote-desktop/apply-proxy-fix.ps1` does the same rewrite on a PC that is already
installed: it backs up `C:\TechMapRemote\config.json`, writes the setting, restarts the
scheduled task and waits for the server to answer. It exists so a fix never means a reinstall.

## 7. What works, and what is still a stub

**Works, in the code and in tests:**

- the flag, and the 503 when it is off;
- the role check, the tenant scoping, and the ownership check;
- the session row, the eight-hour expiry, and the audit rows for start, end and expiry;
- the screen: it asks for the session before drawing, shows the time left, and ends the
  session when the person leaves;
- the Remote button, which appears only when the API says this person may open one;
- `tests/web/remote-desktop.test.mjs` — 6 tests, run with `npm run test:web`.

**Stubbed, and named as such:**

- **Single sign-on into MeshCentral.** The iframe opens MeshCentral's own screen and the person
  signs in there once per browser session. Removing that sign-in is the login-token work: it
  needs the server's `loginTokenKey` and has to be verified against a running MeshCentral,
  neither of which exists yet. The port is `MeshCentralPort`, so only that implementation
  changes when it is done.
- **Deep link to one machine.** The session stores `mesh_node_id`, but the address today is
  the server's home screen. The exact deep-link form is not written into the code as a guess.
- **Pushing the agent onto other Windows machines** the connector finds. Today the agent goes
  on the connector machine (the script does it), and other machines in the client's network are
  reached with **MeshCentral Router** from that machine over RDP. Installing an agent on a
  discovered machine needs admin credentials on that machine, which is a design conversation
  of its own.
- **MeshCentral users and device groups.** The TechMap session is not yet mirrored into a
  MeshCentral account per person, so "only his own company's machines" is enforced by the
  MeshCentral account the person signs in with, not by TechMap.

**Not run here, and it must be said:** the repository's own `npm run typecheck`, `lint` and
API test suite could not be run in this environment, because dependency installation does not
fit the sandbox's limits (repeated `npm ci` attempts were killed at two minutes). The two
dependency-free files were typechecked on their own with `tsc --strict`, and the SQL follows
the shape of the migrations next to it, but a CI run is the real answer. **CI must pass before
this merges.**

## 8. What Mo does himself

One thing: run the script once on the Windows PC, in an Administrator PowerShell, and paste the
two printed values into the API's environment on Railway. Everything else is in the app.

## 9. Next, in order

1. Run the script, turn the flag on, and open a session on his own machine. That is the moment
   the feature is real.
2. Wire the login token, so the second sign-in disappears.
3. One MeshCentral device group per company, and a MeshCentral account per TechMap user, so
   "his own company's machines" is enforced on both sides.
4. Push the agent to discovered Windows machines, with the credentials step designed properly.
5. Then the device control in `17-ROUTER_MANAGEMENT_SPEC.md` gets the same treatment: the
   safety design for a Wi-Fi password change (wired or wireless connector, rollback timer,
   before/after confirmation) is already written up in the research page.
