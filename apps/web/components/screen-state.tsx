'use client';

import type { ReactNode } from 'react';
import { EmptyState as UiEmptyState, LoadingState, ResourceAlerts } from './ui';

/**
 * The old screen-state helpers, kept as a thin bridge to the design system.
 *
 * Several screens still call these; rather than let them keep their own unstyled states
 * (which is how the product ended up with two visual languages), each one now renders the
 * shared component. `DefaultFilterNote` deliberately renders nothing: explaining a default
 * filter in prose was the site-default bug written out as a sentence, and the fix is the
 * filter itself, not a note about it.
 */
export interface ScreenResourceState {
  error: string;
  canRetry: boolean;
  needsMfa: boolean;
  needsSignIn: boolean;
  reload: () => void;
}

export function ScreenAlerts({ resource, what }: { resource: ScreenResourceState; what: string }) {
  return <ResourceAlerts resource={resource} what={what} />;
}

export function LoadingNote({ what }: { what: string }) {
  return <LoadingState label={`Loading ${what}`} />;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <UiEmptyState title={title}>{children}</UiEmptyState>;
}

export function DefaultFilterNote(_props: { what: string; filter: string; value: string }) {
  return null;
}
