import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { IconGrid } from '@/components/ui/icons';
import { REFRESH_COOKIE } from '../lib/bff';

export const dynamic = 'force-dynamic';

/**
 * The front door.
 *
 * Someone who already has a session goes straight to the work: a landing page between them
 * and their sites is a second front door to keep in step with the app, and the first thing
 * it does is make them click again.
 *
 * Someone who does not gets the same card as sign-in - the brand, one sentence about what
 * this is, and a way in - because "Sign in" alone tells a visitor nothing about what they are
 * signing in to, and a bare paragraph at the front door reads as a product that is not
 * finished.
 */
export default async function HomePage() {
  const jar = await cookies();

  // The cookie only says this browser had a session. If it has expired, the app's own
  // screens ask them to sign in again - the root does not need to check the token itself.
  if (jar.get(REFRESH_COOKIE)?.value) {
    redirect('/sites');
  }

  return (
    <main className="auth">
      <div className="auth__card">
        <div className="auth__brand">
          <span className="auth__mark" aria-hidden="true">
            <IconGrid size={16} />
          </span>
          <span className="auth__wordmark">
            <strong>TechMap</strong>
            <small>by Compu Mob</small>
          </span>
        </div>

        <h1 className="auth__title auth__title--lg">Every site, documented.</h1>
        <p className="auth__sub">
          TechMap is the record of the networks Compu Mob installs and supports: customers and
          their sites, the assets on each one, the networks and connections between them, the
          documents that go with them, and a site report a client can read.
        </p>

        <Link className="btn btn--primary auth__submit" href="/signin">
          Sign in
        </Link>

        <p className="auth__foot">
          <Link href="/forgot-password">Forgot your password?</Link>
        </p>
      </div>
    </main>
  );
}
