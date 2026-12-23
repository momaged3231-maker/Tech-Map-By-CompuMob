'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiConfigError, ApiNetworkError, apiFetch } from './session-client';

export interface ApiErrorBody {
  code?: string;
  message?: string;
}

export async function readApiError(response: Response): Promise<ApiErrorBody> {
  const body = (await response.json().catch(() => ({}))) as { error?: ApiErrorBody };
  return body.error ?? {};
}

export interface PageInfo {
  limit: number;
  total: number;
  nextCursor: string | null;
}

export interface ApiResource<T> {
  data: T | null;
  /** Present when the endpoint pages; null for a resource that is not a list. */
  page: PageInfo | null;
  error: string;
  canRetry: boolean;
  needsMfa: boolean;
  needsSignIn: boolean;
  busy: boolean;
  reload: () => void;
}

/**
 * One GET, with the failure states the customers screen established: a missing API
 * origin, an unreachable API and a refused request are different problems, and the
 * page must never sit on "Loading…" when one of them happens.
 *
 * `path` of null keeps the hook idle, for data that depends on a selection.
 */
export function useApi<T>(path: string | null): ApiResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [page, setPage] = useState<PageInfo | null>(null);
  const [error, setError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState(path !== null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (path === null) {
      setBusy(false);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setError('');
    setCanRetry(false);
    setNeedsMfa(false);
    setNeedsSignIn(false);

    void (async () => {
      let response: Response;
      try {
        response = await apiFetch(path);
      } catch (caught) {
        if (cancelled) return;
        if (caught instanceof ApiConfigError) {
          setError(caught.message);
        } else if (caught instanceof ApiNetworkError) {
          setError('The API did not answer. It may be down or the address may be wrong.');
          setCanRetry(true);
        } else {
          setError('Something went wrong while loading this page.');
          setCanRetry(true);
        }
        setBusy(false);
        return;
      }

      if (cancelled) return;

      if (!response.ok) {
        const problem = await readApiError(response);
        if (problem.code === 'MFA_REQUIRED') setNeedsMfa(true);
        else if (response.status === 401) setNeedsSignIn(true);
        else if (problem.code === 'TENANT_REQUIRED' || problem.code === 'TENANT_FORBIDDEN') {
          setError('Your account has no active tenant yet.');
        } else if (problem.code === 'SERVICE_UNAVAILABLE') {
          setError('The API has no database configured.');
        } else {
          setError(problem.message ?? 'Could not load this page.');
          setCanRetry(true);
        }
        setBusy(false);
        return;
      }

      const body = (await response.json()) as { data: T; page?: PageInfo };
      setData(body.data);
      setPage(body.page ?? null);
      setBusy(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [path, nonce]);

  return { data, page, error, canRetry, needsMfa, needsSignIn, busy, reload };
}

/**
 * A list that pages. The screen keeps its own filter in `path`; this hook owns the
 * cursor, so a screen never builds a cursor string by hand and cannot forget to reset
 * it when the filter changes.
 *
 * `data` is the rows themselves, exactly like `useApi`, so existing rendering code
 * does not change; `page`, `next`, `previous` and `atFirstPage` drive the pager.
 */
export function usePagedApi<T>(
  path: string | null,
  pageSize = 25,
): ApiResource<T[]> & {
  next: () => void;
  previous: () => void;
  atFirstPage: boolean;
} {
  const [cursor, setCursor] = useState<string | null>(null);
  const [trail, setTrail] = useState<(string | null)[]>([]);

  // A new filter means a new list: start from the first page rather than keeping a
  // cursor that belonged to the previous one.
  useEffect(() => {
    setCursor(null);
    setTrail([]);
  }, [path]);

  const separator = path && path.includes('?') ? '&' : '?';
  const url =
    path === null
      ? null
      : `${path}${separator}limit=${pageSize}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;

  const resource = useApi<T[]>(url);

  const next = useCallback(() => {
    const nextCursor = resource.page?.nextCursor ?? null;
    if (!nextCursor) return;
    setTrail((history) => [...history, cursor]);
    setCursor(nextCursor);
  }, [resource.page?.nextCursor, cursor]);

  const previous = useCallback(() => {
    setTrail((history) => {
      if (history.length === 0) return history;
      setCursor(history[history.length - 1] ?? null);
      return history.slice(0, -1);
    });
  }, []);

  return { ...resource, next, previous, atFirstPage: trail.length === 0 };
}
