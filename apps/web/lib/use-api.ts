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
  /** Null when the API was asked not to count: "not counted" is not zero. */
  total: number | null;
  nextCursor: string | null;
}

/**
 * A short-lived cache of GET responses, so moving between screens does not refetch the
 * customer and site lists the previous screen just loaded.
 *
 * Twenty seconds: long enough for a person clicking through screens, short enough that a
 * record created elsewhere shows up without a hard refresh. An explicit reload always
 * bypasses and clears the entry, so a screen that has just written something is never
 * looking at a stale copy.
 */
const GET_CACHE_MS = 20_000;
const getCache = new Map<string, { at: number; data: unknown; page: PageInfo | null }>();

/** Drops every cached GET, so a session change is never read through a copy from before it. */
export function clearApiCache(): void {
  getCache.clear();
}

function readCache<T>(path: string): { data: T; page: PageInfo | null } | null {
  const hit = getCache.get(path);
  if (!hit) return null;
  if (Date.now() - hit.at > GET_CACHE_MS) {
    getCache.delete(path);
    return null;
  }
  return { data: hit.data as T, page: hit.page };
}

export interface ApiResource<T> {
  data: T | null;
  /** Present when the endpoint pages; null for a resource that is not a list. */
  page: PageInfo | null;
  error: string;
  canRetry: boolean;
  needsMfa: boolean;
  needsSignIn: boolean;
  /** The API refused the read for this role: a state, not an empty list. */
  permissionDenied: boolean;
  /** The read failed for a reason a person must see: render that, never "nothing here". */
  blocked: boolean;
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
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [busy, setBusy] = useState(path !== null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => {
    // The caller has just changed something, or wants a fresh read: drop what we hold.
    if (path !== null) getCache.delete(path);
    setNonce((value) => value + 1);
  }, [path]);

  useEffect(() => {
    if (path === null) {
      setBusy(false);
      return;
    }

    // A fresh copy from a moment ago is shown at once; a reload never reads it.
    const cached = nonce === 0 ? readCache<T>(path) : null;
    if (cached) {
      setData(cached.data);
      setPage(cached.page);
      setBusy(false);
      setError('');
      setCanRetry(false);
      setNeedsMfa(false);
      setNeedsSignIn(false);
      setPermissionDenied(false);
      return;
    }

    let cancelled = false;
    setBusy(true);
    setError('');
    setCanRetry(false);
    setNeedsMfa(false);
    setNeedsSignIn(false);
    setPermissionDenied(false);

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
        // TENANT_REQUIRED is a 403, so it has to be read before the generic 403 branch.
        // Without this order every account that belongs to no company - which is every
        // brand-new Google sign-in - was told its role could not see the page, and was
        // pointed at Members, where it has no membership to change.
        else if (problem.code === 'TENANT_REQUIRED' || problem.code === 'TENANT_FORBIDDEN') {
          setError(
            'This account is not part of a company in TechMap yet. Ask an owner or admin of your company to add you as a member, then reload this page. If you are setting up a new company, contact Compu Mob.',
          );
        } else if (problem.code === 'PERMISSION_DENIED' || response.status === 403) setPermissionDenied(true);
        else if (problem.code === 'SERVICE_UNAVAILABLE') {
          setError('The API has no database configured.');
        } else {
          setError(problem.message ?? 'Could not load this page.');
          setCanRetry(true);
        }
        setBusy(false);
        return;
      }

      const body = (await response.json()) as { data: T; page?: PageInfo };
      getCache.set(path, { at: Date.now(), data: body.data, page: body.page ?? null });
      setData(body.data);
      setPage(body.page ?? null);
      setBusy(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [path, nonce]);

  return {
    data,
    page,
    error,
    canRetry,
    needsMfa,
    needsSignIn,
    permissionDenied,
    // A failed read is a state of its own: a screen must show it instead of an empty list.
    blocked: needsMfa || needsSignIn || permissionDenied || error !== '',
    busy,
    reload,
  };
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
  // count=false: the pager does not need the size of the whole filtered set, and the count
  // is a second statement over the same rows on every list. Ask for it only when a screen
  // actually needs a total (none do today).
  const url =
    path === null
      ? null
      : `${path}${separator}limit=${pageSize}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}&count=false`;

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
