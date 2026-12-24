'use client';

import { useState } from 'react';
import type { ArchivableResource } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';

/**
 * Archive or restore one record, from the list that shows it.
 *
 * Archive never deletes: the row leaves the list, stays auditable, and can be brought
 * back. The button says which of the two it will do, which is the whole reason the
 * summaries carry archivedAt: a list that shows archived records too must not offer
 * "Archive" on a row that is already archived.
 */
export function ArchiveButton({
  resource,
  id,
  archivedAt,
  onDone,
  onError,
}: {
  resource: ArchivableResource;
  id: string;
  archivedAt: string | null;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const archived = archivedAt !== null;

  return (
    <button
      type="button"
      className="btn btn--sm"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        const path = archived
          ? `/api/v1/archive/${resource}/${id}/restore`
          : `/api/v1/archive/${resource}/${id}`;
        void apiFetch(path, { method: 'POST' })
          .then(async (response) => {
            if (response.ok) {
              onDone();
              return;
            }
            onError(
              response.status === 403
                ? 'Your role cannot change this record.'
                : 'That did not work. Try again in a moment.',
            );
          })
          .catch(() => onError('The API did not answer. Try again in a moment.'))
          .finally(() => setBusy(false));
      }}
    >
      {busy ? 'Working…' : archived ? 'Restore' : 'Archive'}
    </button>
  );
}
