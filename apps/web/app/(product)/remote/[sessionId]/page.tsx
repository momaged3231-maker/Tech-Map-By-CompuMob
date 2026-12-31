'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useBreadcrumbs } from '@/components/app-shell';
import { Alert, Card, CardBody, CardHead, LoadingState, PageHeader } from '@/components/ui';
import { closedSessionMessage, sessionTimeLabel } from '@/lib/remote-desktop';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';

interface RemoteSessionBody {
  data: {
    id: string;
    assetId: string | null;
    status: 'open' | 'ended' | 'expired';
    startedAt: string;
    expiresAt: string;
  };
  embedUrl: string;
}

/**
 * One remote desktop session, shown inside the product's own frame.
 *
 * What this screen is responsible for:
 *
 *   - asking the API for the session before drawing anything, so a session that has already
 *     ended says so instead of showing an empty window,
 *   - showing how long is left, because the API closes the session on a timer whether or not
 *     the browser is still open,
 *   - and telling the API when the person leaves. That last part is best effort by nature: a
 *     closed laptop cannot report anything, which is exactly why the session also carries an
 *     expiry and the API closes it on read.
 *
 * The window itself is MeshCentral's, inside an iframe. The person signs in there once per
 * browser session; that sign-in is the piece phase 1 does not remove yet.
 */
export default function RemoteSessionPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId ?? '';
  useBreadcrumbs([{ label: 'Remote desktop' }]);

  const [body, setBody] = useState<RemoteSessionBody | null>(null);
  const [problem, setProblem] = useState('');
  const [ended, setEnded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const endedRef = useRef(false);

  const end = useCallback(
    async (reason: string) => {
      if (!sessionId || endedRef.current) return;
      endedRef.current = true;
      await apiFetch(`/api/v1/remote-desktop/sessions/${sessionId}/end`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
        // keepalive so a page being left still gets the message out.
        keepalive: true,
      }).catch(() => undefined);
      setEnded(true);
    },
    [sessionId],
  );

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    void (async () => {
      const response = await apiFetch(`/api/v1/remote-desktop/sessions/${sessionId}`);
      if (cancelled) return;
      if (!response.ok) {
        const error = await readApiError(response);
        setProblem(closedSessionMessage(error.code));
        return;
      }
      setBody((await response.json()) as RemoteSessionBody);
    })().catch(() => {
      if (!cancelled) setProblem('The API could not be reached. Try again in a moment.');
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // The clock the header reads from, once a minute: a session that has run out must look run
  // out without the person reloading the page.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Leaving the screen ends the session, and the browser's own "page is going away" event is
  // the last chance to say so.
  useEffect(() => {
    const onHide = () => {
      if (endedRef.current) return;
      void end('left the screen');
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
    };
  }, [end]);

  const expiresAt = body?.data.expiresAt;
  const outOfTime = expiresAt ? new Date(expiresAt).getTime() <= now : false;

  return (
    <>
      <PageHeader
        title="Remote desktop"
        subtitle="A window into the client's machine, opened from TechMap. Every session is recorded."
        actions={
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--sm" onClick={() => void end('ended by the person')}>
              End session
            </button>
            <Link className="btn btn--sm btn--ghost" href="/assets">
              Back to assets
            </Link>
          </div>
        }
      />

      {problem ? <Alert tone="error">{problem}</Alert> : null}

      {!problem && !body ? <LoadingState label="Opening the session" /> : null}

      {body ? (
        <Card>
          <CardHead
            title="Session"
            actions={
              <span className="muted">
                {ended ? 'Session ended' : expiresAt ? sessionTimeLabel(expiresAt, now) : ''}
              </span>
            }
          />
          <CardBody tight>
            {outOfTime || ended ? (
              <Alert tone="warning">
                {ended
                  ? 'This session is closed and recorded. Open a new one from the asset when you need it.'
                  : 'This session has reached its time limit and the API will close it. Open a new one from the asset.'}
              </Alert>
            ) : (
              <iframe
                title="Remote desktop session"
                src={body.embedUrl}
                allow="clipboard-read; clipboard-write; fullscreen"
                referrerPolicy="no-referrer"
                style={{ width: '100%', height: 'calc(100vh - 220px)', minHeight: 480, border: 0 }}
              />
            )}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
