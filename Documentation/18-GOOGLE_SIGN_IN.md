# 18 — Sign in with Google

**Status:** implemented on a branch, not merged, not deployed. The code is complete and the
configuration below is not. Until the Supabase project has a Google provider and a redirect
URL registered, the button exists and refuses politely with "Google sign-in is not configured
on this server yet."

## What the app does

`/signin` offers **Continue with Google** above the email and password form. The password form
is unchanged and still works on its own.

The flow is PKCE and it ends in exactly the same session the password form creates, because
the whole session already lives on the server:

1. The browser `POST`s `/auth/oauth/google`. The BFF writes a short-lived `HttpOnly` cookie
   (`techmap_oauth`, `Path=/auth`, 10 minutes, `SameSite=Lax`) holding the PKCE verifier and a
   random flow id, and answers with the Supabase authorize URL for `provider=google`.
2. The browser goes to Google through Supabase.
3. Supabase returns the browser to `/auth/callback?flow=…&code=…`. The BFF checks the flow id
   against the cookie, exchanges the code for a session server-to-server
   (`POST {SUPABASE_URL}/auth/v1/token?grant_type=pkce`), writes the refresh token into the same
   `HttpOnly` cookie a password sign-in uses, clears the attempt cookie, and redirects into the
   app. The access token is not handed to the browser; the app mints one from the cookie, as it
   does after a reload.

Nothing in the browser holds a Supabase key, an access token that outlives the page, or the
PKCE verifier.

### One account, not two

An existing user who signs in with Google lands on the **same** account, not a copy. Supabase
Auth links identities by email: when the Google identity's email matches an existing user's
verified email, the identity is attached to that user rather than a new user being created. The
app keys everything - memberships, roles, tenant - on the Supabase user id, so the person keeps
their tenant and their role.

Two consequences worth knowing:

- Google sign-in does **not** grant anything new. A person with no membership still sees an
  empty app; it is a way in, not a way to be invited.
- Google sign-in lands inside the product. It arrives at `aal1`, and since 2026-12-31 the second
  factor is a per-account switch that is off by default (ADR-0035), so an Owner is not sent to the
  two-factor screen after a Google sign-in or after creating a company unless they turned it on.

## What has to be configured outside the code

Nothing below is a code change. No new environment variable is needed: the BFF already reads
`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.

### A. Google Cloud console (the owner of the Google account, i.e. Mo)

The OAuth client has to belong to a Google Cloud project he controls. Nobody else can create it
on his behalf without access to that project.

1. Open <https://console.cloud.google.com/> and pick or create a project (e.g. `TechMap`).
2. **APIs & Services → OAuth consent screen**: User type *External*; app name `TechMap`;
   support email and developer email his; add scopes `email`, `profile`, `openid`.
   While the publishing status is **Testing**, only accounts listed under *Test users* can sign
   in - add his own Google account there, or publish the app.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `TechMap web`
   - **Authorized redirect URIs** - exactly this one:
     `https://gfcctsfgadsupekbkwfe.supabase.co/auth/v1/callback`
     (this is Supabase's callback, not the app's; the app's own URL is registered in step B)
   - Authorized JavaScript origins: not needed for this flow.
4. Copy the **Client ID** and **Client secret**. They go into Supabase, not into this
   repository, not into Railway, and not into a chat.

### B. Supabase dashboard (same access problem as the migration in #130)

1. **Authentication → Providers → Google**: enable it, paste the Client ID and Client secret
   from A4, save.
2. **Authentication → URL Configuration**:
   - Site URL: `https://tech-map-by-compumob-production.up.railway.app`
   - Redirect URLs - add each origin actually used, with the path `/auth/callback`:
     - `https://tech-map-by-compumob-production.up.railway.app/auth/callback`
     - `http://localhost:3000/auth/callback` (local development)
     - any other host the app is opened on, e.g. the Vercel project's own domain, same path.
   Supabase refuses a `redirect_to` that is not on this list, so a missing entry looks like a
   sign-in that silently does nothing.
3. Nothing else. No SQL, no migration, no deploy-time configuration.

### C. Deploy

Nothing extra. The Railway web service deploys on push to `master` and already has both
Supabase variables. The Google button appears with the next deploy of `apps/web`.

## What was verified, and what was not

- **Verified offline:** the PKCE challenge against the RFC 7636 test vector, the authorize URL
  shape, the callback's flow check, the open-redirect guard, the token-request body, and the
  session parser - `node --test tests/web/oauth.test.mjs`.
- **Not verified:** the live round trip through Google. That needs the two dashboards above and
  a Google account, so it cannot be proven from the repository, and it is not claimed here.
  Once the provider is configured, the proof is: click the button on the deployed site, finish
  at Google, land on `/customers`, then reload the page and confirm the session survives.
