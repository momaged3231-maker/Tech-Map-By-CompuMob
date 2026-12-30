import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy — TechMap',
  description: 'What TechMap stores, why it stores it, and who can see it.',
};

/**
 * The public privacy page. It has to stay true to what the software actually does, so the
 * facts here are the schema's: the tables in infrastructure/supabase/migrations, the private
 * storage bucket for documents, the encrypted device credentials, and the append-only audit
 * trail. When one of those changes, this page changes with it.
 */
const CONTACT = 'dx992013.nn@gmail.com';

const page: CSSProperties = { maxWidth: 760, margin: '0 auto', padding: '48px 24px 96px', lineHeight: 1.65 };
const h2: CSSProperties = { fontSize: 17, margin: '32px 0 8px' };
const muted: CSSProperties = { color: 'var(--text-3)', fontSize: 13 };

export default function PrivacyPage() {
  return (
    <main style={page}>
      <p style={muted}>
        <Link href="/signin">TechMap</Link> · Privacy
      </p>
      <h1 style={{ fontSize: 28, margin: '8px 0 4px' }}>Privacy</h1>
      <p style={muted}>Last updated 30 December 2026</p>

      <p>
        TechMap is network documentation and maintenance software, operated by Compu Mob. Each
        client&apos;s records live in their own tenant, and the people in that tenant are the ones
        who can see them. This page says what the software stores, why, and who else is involved.
      </p>

      <h2 style={h2}>What we store</h2>
      <ul>
        <li>
          <strong>Your account.</strong> Name, email address, your role in each tenant you belong
          to, and the times you sign in. Your password is stored as a hash by our authentication
          provider, never as text. If you turn on two-factor authentication, we hold the shared
          secret for your authenticator app. If you sign in with Google, Google gives us your name,
          email address and profile picture, and we do not receive your Google password.
        </li>
        <li>
          <strong>What you document.</strong> Customers, sites, locations, projects, devices (name,
          asset tag, manufacturer and model, serial number, notes, IP addresses and interfaces),
          networks and connections, diagrams, and any documents you upload.
        </li>
        <li>
          <strong>What the connector sees.</strong> When a network&apos;s owner gives consent, the
          connector on a machine inside that network reports what it found: IP addresses, hardware
          addresses, hostnames and the identifying details devices answer with. A scan only ever
          creates a suggestion; it cannot overwrite a field a person typed.
        </li>
        <li>
          <strong>Device credentials.</strong> A username in clear, and the password or secret
          encrypted with AES-256-GCM using a key held outside the database. Revealing one is one
          device at a time, after you re-enter your own account password (and your code, where
          two-factor is on), and every reveal is recorded in the audit trail.
        </li>
        <li>
          <strong>Work records.</strong> Alerts raised by scans, faults, visits, and the audit trail:
          who did what, to which record, when, and whether it succeeded.
        </li>
        <li>
          <strong>Consent records.</strong> Who gave permission to scan which site, when, and when
          that permission expires. A consent lasts a year and is renewed by a fresh confirmation,
          never by silence.
        </li>
      </ul>

      <h2 style={h2}>Cookies</h2>
      <p>
        TechMap sets only what signing in needs: a refresh-token cookie that the page&apos;s scripts
        cannot read, a short-lived cookie for a sign-in attempt in progress, and the session cookie
        our authentication provider sets. There are no advertising or analytics cookies.
      </p>

      <h2 style={h2}>Who can see your records</h2>
      <p>
        People in your tenant, according to their role: an owner or admin sees everything in the
        tenant, an engineer or technician sees and edits the documentation, and a viewer or auditor
        can read but not change it. The operator of the service does not browse client records;
        access for support happens with your agreement. Uploaded files sit in a private bucket and
        are served only through short-lived signed links after a permission check.
      </p>

      <h2 style={h2}>Who processes it</h2>
      <ul>
        <li>Supabase — the database, the authentication service, and file storage.</li>
        <li>Railway — hosting for the web app and the API.</li>
        <li>Google — only if you choose to sign in with Google.</li>
      </ul>
      <p>
        These providers process the data on our instructions. We do not sell it, and we do not use
        it for advertising.
      </p>

      <h2 style={h2}>How long we keep it</h2>
      <p>
        Records are kept for as long as the tenant exists. Deleting a customer, site or document
        archives it: the record stays in the database so history and the audit trail stay true. The
        exception is a device credential, which is really deleted when you delete it. There is no
        automatic purge and no retention limit you have to race.
      </p>

      <h2 style={h2}>Your choices</h2>
      <p>
        Ask an owner or admin of your tenant to correct your details or to remove a record. Device
        credentials you remove are gone. If you want your account or a whole tenant closed, ask the
        operator. You can also ask what we hold about you.
      </p>

      <h2 style={h2}>Contact</h2>
      <p>
        Questions about this page or about your data: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>

      <p style={muted}>
        This page describes how the software behaves today. It is written by the people who build
        TechMap and is reviewed whenever the data model changes.
      </p>
    </main>
  );
}
