'use client';

import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';
import { Card, CardBody, CardHead, Field } from '@/components/ui';

/**
 * Starting a diagram, on the site it draws.
 *
 * A diagram is a topology of one site, so it is created from that site. What happens inside it
 * - nodes, edges, positions - stays on the diagram screen, because those belong to one diagram
 * rather than to the site.
 */
export function DiagramCreate({
  siteId,
  siteName,
  onCreated,
  onCancel,
}: {
  siteId: string;
  siteName?: string | undefined;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !siteId) return;
    setMessage('');
    setSaving(true);
    try {
      const response = await apiFetch('/api/v1/diagrams', {
        method: 'POST',
        body: JSON.stringify({ siteId, name: trimmed }),
      });
      if (response.status !== 201) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED' ? 'Your role cannot add a diagram.' : (problem.message ?? 'That did not work.'),
        );
        return;
      }
      setName('');
      setMessage('Diagram added. Open it on the Diagrams screen to draw it.');
      onCreated();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="New diagram"
        sub={siteName ? `A topology of ${siteName}.` : 'A topology of this site.'}
        actions={
          <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
            Close
          </button>
        }
      />
      <CardBody>
        <form className="form-grid" onSubmit={onSubmit}>
          <Field label="Name" htmlFor="diagram-name">
            <input
              id="diagram-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              placeholder="e.g. Ground floor data"
              autoFocus
            />
          </Field>
          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={saving || !siteId}>
              Add diagram
            </button>
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
        {message ? (
          <p className="toast" role="status">
            {message}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
