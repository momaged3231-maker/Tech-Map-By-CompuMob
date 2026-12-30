import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms — TechMap',
  description: 'The terms you agree to when you use TechMap.',
};

/**
 * The public terms page. Plain language, and only promises the software keeps: the consent
 * rule the discovery connector enforces, the credential reveal that needs the account password,
 * and the archive-instead-of-delete behaviour the schema implements. Anything the product does
 * not do is not claimed here.
 */
const CONTACT = 'dx992013.nn@gmail.com';

const page: CSSProperties = { maxWidth: 760, margin: '0 auto', padding: '48px 24px 96px', lineHeight: 1.65 };
const h2: CSSProperties = { fontSize: 17, margin: '32px 0 8px' };
const muted: CSSProperties = { color: 'var(--text-3)', fontSize: 13 };

export default function TermsPage() {
  return (
    <main style={page}>
      <p style={muted}>
        <Link href="/signin">TechMap</Link> · Terms
      </p>
      <h1 style={{ fontSize: 28, margin: '8px 0 4px' }}>Terms of use</h1>
      <p style={muted}>Last updated 30 December 2026</p>

      <p>
        TechMap is network documentation and maintenance software, operated by Compu Mob. By
        signing in or using it, you agree to what follows.
      </p>

      <h2 style={h2}>What TechMap is</h2>
      <p>
        TechMap records what a network is made of — customers, sites, devices, addresses, networks,
        documents — and the work done on it: alerts, faults and visits. It is a record of what
        people documented and observed. It is not a live monitoring service, and it does not
        guarantee that a record is complete or current; the people who maintain the network are
        responsible for what they enter.
      </p>

      <h2 style={h2}>Your account</h2>
      <p>
        Use your own account and keep your password and second factor to yourself. An owner or
        admin of a tenant decides who joins it and in what role. Tell us straight away if you think
        someone else has your account. You are responsible for what is done with your account.
      </p>

      <h2 style={h2}>Only document networks you are allowed to</h2>
      <p>
        Enter information about networks you own or are authorised to work on. The discovery
        connector may only be run on a network whose owner has given consent in the app, and that
        consent is recorded with a date and an expiry. Do not use TechMap to probe a network you
        have no permission to touch.
      </p>

      <h2 style={h2}>Device credentials</h2>
      <p>
        TechMap can store the username and password for equipment so a technician can open it from
        the app. Store only credentials you are entitled to hold, and treat the ability to reveal
        one as the ability to change that device. Revealing a credential needs your account
        password again and is recorded in the audit trail.
      </p>

      <h2 style={h2}>Your data stays yours</h2>
      <p>
        The records you put into a tenant belong to that tenant. We process them to run the
        service, as the privacy page describes. Deleting a record archives it rather than erasing
        it, except for device credentials, which are deleted for real.
      </p>

      <h2 style={h2}>Availability and changes</h2>
      <p>
        TechMap is a young product and it changes. Features may be added, changed or withdrawn, and
        the service may be unavailable while we work on it. Keep your own copy of any document you
        cannot afford to lose. We will not move your data to a different purpose without telling
        you.
      </p>

      <h2 style={h2}>Liability</h2>
      <p>
        TechMap is provided as it is. To the extent the law allows, we are not liable for indirect
        loss, lost profit or lost data arising from your use of it, and our total liability is
        limited to what you paid us for the service in the twelve months before the claim. Nothing
        here limits liability that cannot be limited by law.
      </p>

      <h2 style={h2}>Ending use</h2>
      <p>
        You can stop using TechMap at any time. To close an account or a tenant, ask the operator;
        archived records and the audit trail may remain after a tenant is closed, because they are
        the history of work that was done.
      </p>

      <h2 style={h2}>Contact</h2>
      <p>
        Questions about these terms: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </main>
  );
}
