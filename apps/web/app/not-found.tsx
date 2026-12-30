import Link from 'next/link';
import { IconGrid } from '@/components/ui/icons';

/**
 * The page for an address that does not exist.
 *
 * The framework's default is a bare "404 | This page could not be found." with no
 * way back, which reads like the app broke. This says what happened and offers the
 * two places people actually want: the list they came from and the way in.
 *
 * It wears the same card as the sign-in screen, for the same reason: a person who
 * mistypes an address is looking at the product, not at the browser.
 */
export default function NotFound() {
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

        <h1 className="auth__title">That page does not exist</h1>
        <p className="auth__sub">
          The address may be out of date, or the thing it pointed at may have been archived.
          Nothing was changed.
        </p>

        <div className="auth__form">
          <Link className="btn btn--primary auth__submit" href="/sites">
            Go to sites
          </Link>
          <Link className="btn auth__submit" href="/customers">
            Go to customers
          </Link>
        </div>
      </div>
    </main>
  );
}
