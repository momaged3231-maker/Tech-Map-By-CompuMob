# Batch 2 — Supabase Auth + BFF Session Design (incl. AAL2)

**Status:** DESIGN CORRECTION — documentation only. No login code, middleware, callbacks, guards, or token storage implemented yet. No provider proof claimed.
**Base:** `5c4584e756821eed0664b24db07498225f886f3f` (Batch 1 + remediation + PGlite harness, CI green)
**Approved boundaries (unchanged):** browser access token **memory only**; refresh token **HttpOnly Secure SameSite cookie**; Next.js BFF owns session creation/refresh/logout cookie handling; independent NestJS API validates Bearer access tokens; Tenant Owner/Admin require verified **AAL2** (`aal1` insufficient); no tokens in `localStorage`/`sessionStorage`/IndexedDB; no service-role key or signing secret in ordinary web/API auth configuration.

> **Stop-condition assessment (read first):** This design **can** be implemented safely with supported Supabase Auth behavior **iff the isolated project uses asymmetric signing keys** (ES256/RS256 + JWKS — the current default for new projects). If the only available test project still uses legacy symmetric HS256, API verification would require the shared JWT secret server-side, conflicting with the approved “no signing secret in ordinary API configuration” boundary. **Smallest alternatives for PO approval in that case:** (a) preferred — migrate the test project to asymmetric signing keys in the Supabase dashboard (no code/secret change); or (b) explicitly approve a time-boxed API-only `SUPABASE_JWT_SECRET` exception for symmetric verification. The design below assumes (a) / asymmetric; symmetric handling is specified only to make the conflict explicit (§4).

## 1. Compatibility findings (why a custom BFF shape is required)

| Supabase SSR default behaviour | Conflict with approved design | Resolution in this design |
|---|---|---|
| `@supabase/ssr` (`createBrowserClient`/`createServerClient`) persists the **whole session (access + refresh)** in cookies (chunked `sb-<ref>-auth-token.*`) | Access token would be persistent + JS-adjacent, violating memory-only | Browser never uses a persistent Supabase browser session. All Supabase Auth calls are made **server-side by the BFF**; only the refresh token is persisted (custom HttpOnly cookie, §2) |
| `@supabase/supabase-js` browser client defaults to `localStorage` persistence | Forbidden storage | Browser client (if used at all for UI-only calls) MUST be `persistSession:false, autoRefreshToken:false`; authoritative session lives in BFF + memory |
| SSR middleware `updateSession` refreshes on (potentially) every request | Concurrent refresh-token rotation races (§3) | Refresh is centralised in **one BFF endpoint with single-flight**; middleware does not auto-refresh per request |
| MFA enrol/challenge (`auth.mfa.enroll/challenge/verify`) is normally a browser-client flow | Browser would need a persisted session to call it | BFF proxies MFA operations server-side using the reconstructed session (§6); TOTP secret is returned once to the user over the same-origin authenticated channel, never logged |

Verified 2026-12-22: `@supabase/ssr@0.12.7`, `@supabase/supabase-js@2.121.0`, `jose@6.3.1` (for future API JWKS verification) exist on npm. **Availability is not proof** — §9 lists what remains provider-dependent.

## 2. BFF session architecture

```
Browser (memory only: access token) ──Bearer──▶ NestJS API (verify JWT/JWKS + aal + DB membership)
        │  same-origin HTTPS, CSRF-protected (§5)
        ▼
Next.js BFF (/auth/* route handlers, server-only)
        │  server-to-server HTTPS
        ▼
Supabase Auth (SUPABASE_URL + publishable key as apiKey)
        │
        └── Refresh token ⇄ HttpOnly Secure SameSite cookie (Path=/auth) held by browser, readable only by BFF
```

**Token custody invariants:**
- **Access token:** exists only in browser JS memory (module state) after BFF returns it in the JSON body of the login/refresh/MFA response over same-origin HTTPS. Never persisted anywhere in the browser. Lost on reload → re-minted by BFF (§3).
- **Refresh token:** exists only as an HttpOnly cookie value. Browser JS cannot read it (XSS cannot exfiltrate it). It is read exclusively by BFF route handlers, forwarded server-to-server to Supabase Auth, and **rotated** on every use (§3). Cookie attributes: `HttpOnly; Secure; SameSite=Lax; Path=/auth` with **no asserted provider-derived Max-Age** (see §3 lifetime correction — Supabase does not expose a directly usable refresh-token expiry for this purpose; cookie lifetime is an unresolved session-policy decision, not invented here).
- **Publishable key** (`sb_publishable_…`, current naming): public-by-design API key used by the BFF server as `apikey` when calling Supabase Auth. It is **not** a secret and grants nothing without valid user credentials/tokens. Browser needs **no** Supabase key at all in this design (all Auth calls go through BFF), so no `NEXT_PUBLIC_*` Supabase variables are required.
- Passwords/TOTP codes (during login/MFA) transit the BFF server-to-server to Supabase Auth: never logged, never stored, TLS-only, held in memory for the single request.

**BFF endpoints (design; none implemented yet):**

| Endpoint | Method | Purpose | Returns to browser JS |
|---|---|---|---|
| `/auth/login` | POST (CSRF-protected) | `signInWithPassword` server-side; sets refresh cookie | Access token (memory) + minimal profile flag `mfaRequired` |
| `/auth/token` | POST (CSRF-protected) | Refresh: mint new access token from HttpOnly cookie; rotate cookie | New access token (memory) |
| `/auth/mfa/enroll` | POST (CSRF-protected, aal1 session OK) | Start TOTP enrolment for Owner/Admin | Factor id + otpauth secret/QR payload (once) |
| `/auth/mfa/verify` | POST (CSRF-protected) | `mfa.challenge`+`verify` server-side → step-up to aal2 | New **aal2** access token (memory) + rotated refresh cookie |
| `/auth/logout` | POST (CSRF-protected) | `signOut` (global, §7) + clear cookie + drop memory token | 204 |
| `/auth/callback` | GET | OAuth/magic-link code exchange server-side (if enabled later) → sets refresh cookie, redirects to app | Redirect only (no token in URL to JS storage) |

## 3. Refresh rotation, reload, and concurrent-refresh handling

- **Reload:** memory access token is gone. App boot calls `POST /auth/token` (coordinated per §3.1); BFF reads refresh cookie → Supabase `refreshSession` → **rotation:** provider issues new access + new refresh token and invalidates the presented (single-use) refresh token. BFF writes the rotated refresh token to the HttpOnly cookie and returns only the access token. Session therefore survives reload without any persistent JS-readable storage.
- **Proactive renewal:** browser schedules `POST /auth/token` shortly before the access token’s `exp` (client reads `exp` from the JWT it holds in memory — scheduling only, API still verifies). On API `401` (expired/invalid), browser attempts refresh-and-retry **once through the coordinated path**, then forces re-login.

### 3.1 Refresh concurrency: cross-tab coordination and its limits (corrected)

In-memory single-flight in one JavaScript context coordinates only that tab. The design therefore layers coordination explicitly, without claiming race recovery that has not been proven:

1. **Same-tab single-flight:** one in-flight refresh promise memoises concurrent timers/`401`s into one `/auth/token` call.
2. **Cross-tab coordination (same browser profile/origin):** refresh is acquired under the **Web Locks API** (`navigator.locks.request('techmap-auth-refresh', …)`) so only one tab presents the refresh token at a time; the lock-holding tab performs the BFF refresh and **BroadcastChannel**-notifies other tabs (`techmap-auth-session: refreshed` with no token material — tabs then call `/auth/token` *after* the lock, reading the already-rotated cookie from the browser jar, or simply re-enter single-flight). Lock acquisition includes a bounded wait; on timeout the tab proceeds to a forced re-login rather than presenting a stale token blindly.
3. **When Web Locks/BroadcastChannel are unavailable** (older browser, non-secure context, API unsupported): fall back to same-tab single-flight only, accept the elevated race probability, and rely on fail-closed re-login on refresh failure. iframe/worker contexts without lock support degrade identically — never to silent token reuse.
4. **Sufficiency for the deployment topology:** cross-tab locks coordinate tabs of **one browser profile**. They do **not** coordinate independent BFF server instances/processes that may receive near-simultaneous `/auth/token` requests (e.g., two tabs whose lock coordination failed, retry storms, or any non-browser caller holding a copied cookie). Refresh is never performed in middleware per-request (only the token endpoint + login/MFA/logout touch the refresh token), which minimises — but does not eliminate — cross-instance presentation of the same pre-rotation token.
5. **Server-side distributed coordination — required?** Preventing simultaneous presentation across BFF instances would require a shared atomic compare-and-rotate/lock primitive keyed by session (e.g., a DB-backed refresh lock in PostgreSQL, or an external store such as Redis). **This correction does not introduce Redis or any new infrastructure dependency.** Whether server-side coordination is required is an explicit open decision for the implementation batch, to be resolved by the `P-AUTH-03` provider test evidence (§9) and, if needed, a PO-approved design amendment (PostgreSQL-backed lock is the leading candidate as it reuses the approved database; Redis would be a material architecture addition requiring PO approval). Until then, **no race recovery is claimed**.
6. **Retry honesty:** retrying with a rotated cookie is **not guaranteed** to work when the failed request already arrived carrying the old cookie — the BFF cannot retroactively substitute the cookie value that a concurrent response later set for a request already processed. Any “retry once with the new cookie” behaviour depends on a *subsequent* request from the browser (which will carry the updated jar) succeeding on its own merits, and is a test hypothesis (`P-AUTH-03`), not a design guarantee.

### 3.2 Refresh-cookie lifetime (corrected — no provider-derived Max-Age claim)

Three distinct lifetimes must not be conflated:

| Lifetime | Meaning | Source of truth |
|---|---|---|
| Refresh-token single-use rotation | Each presented refresh token is consumed and replaced; replay/reuse may be detected by the provider | Supabase Auth session mechanics (provider-tested, §9) |
| Supabase session lifetime / inactivity policy | How long a session/refresh family remains valid, incl. inactivity expiry | Project Auth settings (provider-configured; values not invented here) |
| Browser cookie persistence | How long the browser stores the HttpOnly cookie (`Max-Age`/`Expires` vs session cookie) | **This design's cookie settings** |

**Correction:** Supabase does **not** expose a directly usable per-refresh-token expiry from which `Max-Age` can always be derived (the session response exposes access-token expiry; refresh validity is governed by the project session/inactivity policies above, not a refresh-token `exp` claim the BFF can rely on). Therefore this design **does not** claim a provider-derived `Max-Age`.

**Safest choice without inventing numeric limits (proposed, policy-gated):** set the refresh cookie as a **session cookie** (no `Max-Age`/`Expires`) **unless/until** the still-open session policy (§10) approves a persistence lifetime. **Browser behaviour note (corrected):** a session cookie is *intended* to live until the browser closes, but retention across browser restarts **depends on browser/session-restore behaviour** — browsers with tab/session restore enabled may resurrect session cookies after restart. This design therefore **does not claim guaranteed deletion at browser shutdown** and must not rely on shutdown as a security boundary; re-authentication/rotation/revocation (§3, §7) remain the controls. Reload-survival within a live browser session works via §3. If the PO later approves persistent sessions, `Max-Age` must be set from that approved policy value — explicitly **unresolved** here, not guessed. Provider rotation (§3.1) applies identically in both cases.

## 4. JWT verification at the API (asymmetric preferred; symmetric = explicit conflict)

**Preferred (asymmetric, current Supabase default):**
- API fetches the project JWKS from `GET {SUPABASE_URL}/auth/v1/.well-known/jwks.json` (HTTPS), caches per `kid` with bounded TTL + refresh-on-unknown-`kid` (key rotation), using `jose` `createRemoteJWKSet`/`jwtVerify` (implementation batch).
- Verify: signature (allowlisted `alg` ∈ project asymmetric set, never `none`), `iss = {SUPABASE_URL}/auth/v1`, `aud = authenticated`, `exp`/`nbf`/`iat`, `sub`. Then read `aal` claim (§6/§7). **No signing secret exists in API config** — only public keys from JWKS.
- JWKS fetch failure → **fail closed** (503/401, no unsigned fallthrough); short bounded cache may serve last-known-good keys during transient outage (availability vs revocation-lag trade-off documented at implementation).

**Symmetric (legacy HS256) — conflict, not silently adopted:**
- Verification would require the shared JWT secret in API server env (`SUPABASE_JWT_SECRET`), violating the approved boundary. **Do not implement symmetric verification without PO approval.** Smallest alternatives: migrate test project to asymmetric keys (preferred), or PO time-boxed API-only secret exception. Browser/BFF never hold either secret.

## 5. CSRF and Origin protections (cookie-authenticated BFF endpoints)

Bearer-to-API calls are not ambient-authority (no cookie credential sent to the API), so classic CSRF against the **API** does not apply; the **BFF cookie endpoints** are the CSRF surface (refresh cookie is ambient on same-site requests):

| Control | Specification |
|---|---|
| Cookie | `SameSite=Lax` (Strict would break the OAuth callback top-level flow if enabled; Lax + checks below cover POST CSRF), `Secure`, `HttpOnly`, `Path=/auth` |
| Origin check | Every mutating BFF endpoint (`login`, `token`, `mfa/*`, `logout`) requires `Origin` (fallback `Referer`) ∈ exact allowlist of web origins for that environment; mismatch → 403, no token issued/rotated |
| Fetch metadata | Require `Sec-Fetch-Site: same-origin` when present; reject cross-site POSTs even with matching Origin spoof attempts |
| Custom header | Require `X-TechMap-BFF: 1` (forces CORS preflight for cross-origin misuse; same-origin JS sets it explicitly) |
| CORS | BFF routes: same-origin only (no CORS headers enabling cross-origin credentialed calls). API CORS: exact web-origin allowlist, no wildcard, `credentials:false` (Bearer header model) |
| Transport | HTTPS-only (HSTS at hosting layer); BFF→Supabase and browser→API/BFF over TLS always |

## 6. Owner/Admin MFA enrolment and AAL2 challenge flow

1. **Login (aal1):** BFF `signInWithPassword` → access token with `aal=aal1`, refresh cookie set (rotated on each BFF auth op). Browser stores access token in memory.
2. **Role discovery:** browser calls API `GET /api/v1/me` (future; Bearer aal1 allowed for this bootstrap endpoint only) → API resolves membership/role from DB. If role ∈ {Tenant Owner, Tenant Admin} (or role later upgraded to one of these, §7), response flags `mfaRequired/aal2Required`.
3. **Enrolment (first privileged login, no verified factor):** browser → `POST /auth/mfa/enroll` → BFF (reconstructs session server-side from refresh cookie) → `auth.mfa.enroll()` → returns factor id + TOTP secret/QR to browser **once** (never logged/stored server-side beyond provider). User confirms in authenticator app.
4. **Challenge/verify (step-up to aal2):** browser captures 6-digit code → `POST /auth/mfa/verify` → BFF `mfa.challenge` + `mfa.verify` → provider issues **aal2** session. BFF rotates refresh cookie, returns aal2 access token to memory (replacing aal1 token).
5. **Protected access:** API admits Owner/Admin only with verified `aal=aal2` (§7). `aal1` sessions may call only bootstrap/logout/MFA endpoints — never tenant data.
6. **Lost factor:** no self-service bypass. Recovery is the OPEN operational policy from Batch 1 (no numeric/SLA invented here); until approved, privileged access fails closed (helpdesk/PO process required).

## 7. Logout, revocation, and stale/downgraded AAL handling

**Honest guarantee limits:** JWT signature verification alone **cannot** instantly invalidate an unexpired access token. Guarantees below are stated per mechanism, with no overclaim:

| Event | Effect (designed) | Limit |
|---|---|---|
| Browser logout | BFF `signOut` (global scope) revokes refresh token(s) server-side, clears cookie, browser drops memory token | Copied access tokens remain cryptographically valid until `exp` **unless** epoch check below applies |
| Revoke-all / password change / MFA reset (privileged) | BFF/API bumps per-user token epoch (`auth_valid_after` in DB); API rejects tokens with `iat < auth_valid_after` on every protected request | Immediate for API-enforced routes (membership lookup already per-request); does not affect non-API systems |
| Role downgrade Admin→Viewer / member removal | API DB membership is authoritative per request → privileged endpoints deny regardless of token claims; epoch bump recommended for privileged accounts | Frontend flags never trusted |
| **Stale AAL** (token issued aal2, role since upgraded to Owner/Admin) | API: DB role requires aal2 but token `aal=aal1` → `403 MFA_REQUIRED`; browser/BFF performs §6 step-up, retries with aal2 token | No grandfathering of pre-upgrade tokens |
| **Downgraded AAL** (factor removed, token still aal2 until exp) | API: privileged routes fail closed when `aal != aal2`; epoch bump on factor removal (§above) collapses the window | Without epoch bump, window = remaining token lifetime (provider-set, not invented here) |
| Refresh reuse/theft detected | Provider family revocation (provider-dependent, §9 test) + BFF clears cookie on failure → re-login | Depends on project reuse-detection settings; verify in provider tests |

## 8. Environment variables (current publishable-key naming)

No `NEXT_PUBLIC_SUPABASE_*` variables are required by this design (browser holds no Supabase key). Required names for the future implementation/proof batches:

```bash
# apps/web/.env.local (BFF server-only; gitignored) and/or CI secrets
SUPABASE_URL=                  # isolated test project URL (server-side use)
SUPABASE_PUBLISHABLE_KEY=      # sb_publishable_… (current naming; legacy anon JWT accepted by provider but name deprecated)
# apps/api/.env: SUPABASE_URL= (same project; JWKS derived as {SUPABASE_URL}/auth/v1/.well-known/jwks.json)
# Synthetic isolated-test users (Batch 2 proof only):
TEST_MFA_ENROLL_EMAIL=    TEST_MFA_ENROLL_PASSWORD=      # NO factor yet — P-MFA-01 enrols it (then reset: delete factor / recreate user between runs)
TEST_MFA_VERIFIED_EMAIL=  TEST_MFA_VERIFIED_PASSWORD=    # already-verified TOTP factor — privileged login / AAL2 cases
TEST_VIEWER_EMAIL=        TEST_VIEWER_PASSWORD=        # separate non-privileged Viewer identity (aal1 permitted routes; NO TOTP required)
```

`.env.example` has been updated to these names. **No service-role key and no JWT signing secret** appear in ordinary web/API configuration (§4 symmetric conflict aside).

## 9. Integration test matrix (offline vs provider-dependent)

**Offline unit tests (no network, runnable in CI without credentials):**

| ID | Test |
|---|---|
| U-AAL-01 | Pure AAL decision: `aal1`+Owner → deny; `aal2`+Owner → allow; `aal1`+Viewer → allow; missing/unknown `aal` → deny (fail-closed) |
| U-AAL-02 | Stale-AAL upgrade case: token aal1 + DB role upgraded to Admin → `MFA_REQUIRED` |
| U-JWT-01 | Locally generated asymmetric keys + fixture JWKS: valid token accepted; tampered signature, `alg=none`, wrong `aud`/`iss`, expired → rejected |
| U-JWT-02 | Symmetric token presented to asymmetric verifier → rejected (no secret path) |
| U-BFF-01 | Cookie builder: HttpOnly/Secure/SameSite=Lax/`Path=/auth` asserted; access token never set as cookie |
| U-BFF-02 | CSRF guards: cross-origin `Origin`, cross-site `Sec-Fetch-Site`, missing custom header → 403 before any provider call (mocked) |
| U-SES-01 | Same-tab single-flight refresh: N concurrent token needs in one context → exactly 1 provider refresh (mocked rotation). Cross-tab lock/BroadcastChannel behaviour is provider/browser-tested (P-AUTH-03), not claimed here. |
| U-SES-02 | Epoch decision: `iat < auth_valid_after` → deny; `iat ≥` → pass (mocked clock/claims) |

**Provider-dependent tests (isolated Supabase project ONLY — blocked until §8 envs are provided; never run against production):**

| ID | Test |
|---|---|
| P-AUTH-01 | Real password login via BFF → refresh cookie set (HttpOnly), access token in memory only; assert no token in `localStorage`/`sessionStorage`/IndexedDB |
| P-AUTH-02 | Reload survival: drop memory token → BFF re-mint via cookie succeeds; rotation observed (old refresh rejected) |
| P-AUTH-03 | Concurrent refresh race (multi-tab via Web Locks/BroadcastChannel + parallel calls): coordinated path holds **or** clean fail-closed re-login; cross-instance race outcome recorded as evidence for the §3.1 server-coordination decision. No race recovery claimed unless this test proves it. |
| P-MFA-01 | First-time enrolment with the unenrolled identity (`TEST_MFA_ENROLL_*`): enrol → verify → API accepts aal2, rejects prior aal1 token for protected routes. Afterwards reset that identity (delete factor / recreate user) so the next run starts unenrolled. |
| P-MFA-02 | Already-verified identity (`TEST_MFA_VERIFIED_*`, TOTP factor pre-enrolled at setup): privileged login with challenge → aal2 accepted. Separately, the dedicated Viewer identity (`TEST_VIEWER_*`, no TOTP factor required): aal1 login → permitted Viewer routes succeed, privileged routes denied. The Viewer identity is **never** the verified-MFA identity (provisioned separately at setup, §10). |
| P-REV-01 | Logout → refresh revoked (reuse fails) + cookie cleared; epoch-bumped token rejected at API before `exp` |
| P-SEC-01 | Cross-origin POST to BFF endpoints rejected; credentialed CORS wildcard absent |

## 10. Exact local environment requirements for real provider testing

To unblock §9 provider tests, the developer/PO must provision (values via gitignored local env files or CI secrets — **never chat, never commits**):

1. An **isolated Supabase dev/test project** (separate from production), with **asymmetric signing keys** (§4) and **MFA enabled**.
2. `SUPABASE_URL` + `SUPABASE_PUBLISHABLE_KEY` for that project (web BFF + API verification derive JWKS from the URL).
3. Synthetic identities created **in that project**, kept separate per §6/P-MFA split: `TEST_MFA_ENROLL_*` (no TOTP factor — enrolment test subject), `TEST_MFA_VERIFIED_*` (TOTP factor already verified — privileged/AAL2 login subject), and `TEST_VIEWER_*` (separate non-privileged Viewer fixture — no TOTP factor required; provisioned as its own user, never reused from the verified-MFA identity). **Never use production identities.** Reset the enrol identity (delete factor / recreate user) between proof runs.
4. For CI: the same names as GitHub Actions secrets; provider tests must be a **separate opt-in job** (skipped when secrets absent) so offline CI never depends on credentials.

Until (1)–(3) exist, Batch 2 implementation must not begin with login/middleware/guards, and no offline test may be presented as provider proof.

*End of design correction. Awaiting isolated test-project environment; no implementation authorized by this document beyond the approved Batch 2 scope once envs exist.*
