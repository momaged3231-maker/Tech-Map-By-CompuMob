import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { REFRESH_COOKIE } from '../lib/bff';

export const dynamic = 'force-dynamic';

/**
 * The front door.
 *
 * Someone who already has a session goes straight to the work: a landing page between them
 * and their sites is a second front door to keep in step with the app, and the first thing
 * it does is make them click again.
 *
 * Someone who does not gets one line about what this is and a way in, because "Sign in"
 * alone tells a visitor nothing about what they are signing in to.
 */
export default async function HomePage() {
  const jar = await cookies();

  // The cookie only says this browser had a session. If it has expired, the app's own
  // screens ask them to sign in again - the root does not need to check the token itself.
  if (jar.get(REFRESH_COOKIE)?.value) {
    redirect('/sites');
  }

  return (
    <main>
      <h1>TechMap</h1>
      <p>
        TechMap documents the networks Compu Mob installs and supports: customers, sites, assets,
        documents, and a site report a client can read.
      </p>
      <p>
        <Link href="/signin">Sign in</Link> · <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </main>
  );
}
