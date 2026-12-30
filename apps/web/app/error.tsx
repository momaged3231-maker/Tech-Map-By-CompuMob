'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { IconAlert } from '@/components/ui/icons';

/**
 * What a person sees when a screen throws.
 *
 * The framework default is a stack trace in production and a blank page in
 * development. This keeps the failure honest without showing it: something broke,
 * nothing was lost, and "Try again" re-renders the segment instead of reloading the
 * whole app. The digest is the one thing worth showing, because it is what makes a
 * support message actionable.
 *
 * It uses the sign-in card's own frame. A failure that arrives as unstyled browser
 * text reads as a broken product rather than a broken screen, and this page can
 * appear in front of a client during a walkthrough.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The console is the only place a browser-side failure can be reported from here;
    // the server side already logs its own.
    console.error(error);
  }, [error]);

  return (
    <main className="auth">
      <div className="auth__card" role="alert">
        <div className="auth__brand">
          <span className="auth__mark" aria-hidden="true">
            <IconAlert size={16} />
          </span>
          <span className="auth__wordmark">
            <strong>TechMap</strong>
            <small>by Compu Mob</small>
          </span>
        </div>

        <h1 className="auth__title">That screen could not load</h1>
        <p className="auth__sub">
          Something went wrong while this page was working. Your data was not changed by it.
        </p>

        <div className="auth__form">
          <button type="button" className="btn btn--primary auth__submit" onClick={reset}>
            Try again
          </button>
          <Link className="btn auth__submit" href="/sites">
            Go to sites
          </Link>
        </div>

        {error.digest ? <p className="auth__note">Reference: {error.digest}</p> : null}
      </div>
    </main>
  );
}
