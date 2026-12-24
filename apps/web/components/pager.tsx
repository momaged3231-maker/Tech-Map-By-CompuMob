'use client';

import type { PageInfo } from '../lib/use-api';

/**
 * One pager for every list screen. It says how much of what the caller can see is on
 * screen, and it never offers "next" when the API said there is nothing after this
 * page, so a list cannot lie about being complete.
 */
export function Pager({
  page,
  atFirstPage,
  onNext,
  onPrevious,
}: {
  page: PageInfo | null;
  atFirstPage: boolean;
  onNext: () => void;
  onPrevious: () => void;
}) {
  if (!page || page.total === 0) return null;

  const shown = page.total;
  return (
    <p style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <button type="button" onClick={onPrevious} disabled={atFirstPage}>
        Previous
      </button>
      <button type="button" onClick={onNext} disabled={!page.nextCursor}>
        Next
      </button>
      <small>
        {shown} in total, {page.limit} per page
        {page.nextCursor ? '' : ' — this is the last page'}
      </small>
    </p>
  );
}
