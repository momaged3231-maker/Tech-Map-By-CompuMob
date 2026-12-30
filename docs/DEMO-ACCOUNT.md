# The demo account

The README and HANDOFF advertise `demo@techmap.demo` / `TechMap-Demo-2026` as the public
sign-in for the live site. This note records what that account actually is, and how to put it
back when it stops working. The password is public on purpose; it is a demo credential, not a
secret.

## What exists

- **Auth user:** Supabase project `gfcctsfgadsupekbkwfe`, `auth.users` id
  `e71108a7-9643-4639-baeb-e38d69786530`, email provider, email confirmed, no MFA.
- **Profile:** `public.users` row with display name `TechMap Demo`.
- **Access:** `public.tenant_memberships` row on the demo tenant
  (`d0000000-0000-0000-0000-0000000000d1`), role `viewer`, status `active`. The viewer role
  reads every screen and changes nothing.

The account was created 24 Dec 2026 and first signed in the same night. It is the only demo
account: do not add a second one.

## When the documented password stops working

On 30 Dec 2026 the live site answered `Invalid login credentials` for the documented pair. The
account was still there, confirmed, not banned, and still a member of the demo tenant; only the
stored password had drifted away from what the README says.

Check that first, in the Supabase SQL editor:

```sql
select id, email, email_confirmed_at, last_sign_in_at, banned_until,
       (encrypted_password is not null) as has_password
from auth.users where email = 'demo@techmap.demo';
```

If the row is there and `banned_until` is null, reset the password to the documented one:

```sql
update auth.users
set encrypted_password = extensions.crypt('TechMap-Demo-2026', extensions.gen_salt('bf')),
    updated_at = now()
where email = 'demo@techmap.demo';
```

Then sign in at `/signin` with `demo@techmap.demo` / `TechMap-Demo-2026`. You should land on
`/customers` with the `TechMap Demo` / `viewer` badge in the header.

If the auth user is genuinely gone, do not recreate it: correct the README and HANDOFF so they
stop advertising a login that fails.
