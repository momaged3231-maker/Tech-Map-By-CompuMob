'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/**
 * What a person sees when a screen throws.
 *
 * The framework default is a stack trace in production and a blank page in
 * development. This keeps the failure honest without showing it: something broke,
 * nothing was lost, and "Try again" re-renders the segment instead of reloading the
 * whole app. The digest is the one thing worth showing, because it is what makes a
 * support message actionable.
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
    <main>
      <h1>That screen could not load</h1>
      <p>
        Something went wrong while this page was working. Your data was not changed by it.
      </p>
      <p>
        <button type="button" onClick={reset}>
          Try again
        </button>{' '}
        <Link href="/sites">Go to sites</Link>
      </p>
      {error.digest ? (
        <p>
          <small>Reference: {error.digest}</small>
        </p>
      ) : null}
    </main>
  );
}
