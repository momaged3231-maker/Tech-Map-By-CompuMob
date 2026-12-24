'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';

/**
 * The three states every list screen needs, in one place so they look the same
 * everywhere and so a screen cannot forget one of them:
 *
 *  - alerts: signed out, two-factor required, and a failed load with a retry
 *  - empty:  nothing here yet, and what to do about it
 *  - loading: a real note rather than a blank page
 *
 * The API failures are distinguished the same way the customers screen has always
 * distinguished them: a refused request, a missing tenant and a missing database are
 * different problems with different fixes, and a screen that reports one of them as
 * "something went wrong" makes the reader hunt for the wrong cause.
 */
export interface ScreenResourceState {
  error: string;
  canRetry: boolean;
  needsMfa: boolean;
  needsSignIn: boolean;
  reload: () => void;
}

export function ScreenAlerts({ resource, what }: { resource: ScreenResourceState; what: string }) {
  return (
    <>
      {resource.needsSignIn ? (
        <p role="alert">
          You are signed out. <Link href="/signin">Sign in</Link>.
        </p>
      ) : null}

      {resource.needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything.{' '}
          <Link href="/mfa">Set up or verify your authenticator</Link>.
        </p>
      ) : null}

      {resource.error ? (
        <p role="alert">
          Could not show {what}. {resource.error}{' '}
          {resource.canRetry ? (
            <button type="button" onClick={resource.reload}>
              Try again
            </button>
          ) : null}
        </p>
      ) : null}
    </>
  );
}

export function LoadingNote({ what }: { what: string }) {
  return (
    <p aria-busy="true" className="loading-note">
      Loading {what}…
    </p>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <p className="empty-state-title">{title}</p>
      {children ? <div className="empty-state-body">{children}</div> : null}
    </div>
  );
}
