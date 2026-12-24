'use client';

import type { PageInfo } from '@/lib/use-api';

/**
 * One pager for every list screen. It says how much of what the caller can see is on
 * screen, and it never offers "next" when the API said there is nothing after this page,
 * so a list cannot lie about being complete.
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
  if (!page) return null;
  if (page.total === 0) return null;
  // A single page has nothing to page through, and a Previous/Next pair for two rows is noise.
  if (atFirstPage && !page.nextCursor) return null;

  return (
    <div className="pager">
      <button type="button" className="btn btn--sm" onClick={onPrevious} disabled={atFirstPage}>
        Previous
      </button>
      <button type="button" className="btn btn--sm" onClick={onNext} disabled={!page.nextCursor}>
        Next
      </button>
      <span className="pager__info">
        {page.total === null
          ? `${page.limit} per page`
          : `${page.total} in total, ${page.limit} per page`}
        {page.nextCursor ? '' : ' · last page'}
      </span>
    </div>
  );
}
