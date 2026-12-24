'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { DIAGRAM_SHAPES, EDGE_KINDS, type DiagramShape, type EdgeKind } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Combobox } from '@/components/ui/combobox';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  Filters,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
} from '@/components/ui';
import { IconDiagrams, IconPlus } from '@/components/ui/icons';
import { Pager } from '@/components/pager';
import { SearchBox } from '@/components/search-box';
import { DefaultFilterNote } from '@/components/screen-state';

interface Customer {
  id: string;
  name: string;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
}

interface Asset {
  id: string;
  assetTag: string;
  name: string;
}

interface Diagram {
  id: string;
  siteId: string;
  name: string;
  description: string | null;
}

interface Node {
  id: string;
  diagramId: string;
  assetId: string | null;
  label: string;
  shape: DiagramShape;
  pageNumber: number;
  x: number;
  y: number;
}

interface Edge {
  id: string;
  diagramId: string;
  fromNodeId: string;
  toNodeId: string;
  label: string | null;
  kind: EdgeKind;
  pageNumber: number;
}

const NODE_WIDTH = 120;
const NODE_HEIGHT = 40;
const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 320;
/** Arrow-key step, and the pause before a nudge is saved. */
const NUDGE_STEP = 10;
const NUDGE_SAVE_MS = 500;

/**
 * Where a node sits, in the SVG's own coordinates.
 *
 * The viewBox is fixed and the element is fluid, so a pointer's client position has
 * to go through the screen CTM to mean anything: without that, a node jumps by the
 * ratio between the rendered width and 640 the moment the window is not exactly the
 * size the diagram was drawn at.
 */
function toUserUnits(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const matrix = svg.getScreenCTM();
  if (!matrix) return { x: clientX, y: clientY };
  const local = point.matrixTransform(matrix.inverse());
  return { x: local.x, y: local.y };
}

/** Keep a node on the page and on whole units, so stored positions stay readable. */
function clampPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(CANVAS_WIDTH - NODE_WIDTH, Math.round(x))),
    y: Math.max(0, Math.min(CANVAS_HEIGHT - NODE_HEIGHT, Math.round(y))),
  };
}

export default function DiagramsPage() {
  useBreadcrumbs([{ label: 'Diagrams' }]);
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  // Every site the caller can see, asked for at the same time as the customer list rather
  // than after it. The customer filter is applied here, so the screen still behaves as one
  // that fetched its sites per customer - it just does not wait two round trips to do it.
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  // The site list is unfiltered by the API (one request, in parallel with the customer list);
  // the customer still narrows it here, so a screen shows the same sites it always did.
  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  // Whether a person picked the site, as opposed to the screen opening on the first one.
  const [siteChosen, setSiteChosen] = useState(false);
  const [query, setQuery] = useState('');
  const diagrams = usePagedApi<Diagram>(
    siteId ? `/api/v1/diagrams?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );
  const assets = useEntityPicker<Asset>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);

  const [diagramId, setDiagramId] = useState('');
  const nodes = usePagedApi<Node>(diagramId ? `/api/v1/diagram-nodes?diagramId=${diagramId}` : null);
  const edges = usePagedApi<Edge>(diagramId ? `/api/v1/diagram-edges?diagramId=${diagramId}` : null);

  const [creating, setCreating] = useState(false);
  const [diagramName, setDiagramName] = useState('');
  const [nodeLabel, setNodeLabel] = useState('');
  const [nodeAssetId, setNodeAssetId] = useState('');
  const [nodeX, setNodeX] = useState('40');
  const [nodeY, setNodeY] = useState('40');
  const [fromNodeId, setFromNodeId] = useState('');
  const [toNodeId, setToNodeId] = useState('');
  const [edgeLabel, setEdgeLabel] = useState('');
  const [edgeKind, setEdgeKind] = useState<EdgeKind>('physical');
  const [message, setMessage] = useState('');

  // Positions the person has moved on screen but the API has not confirmed yet.
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const [savingPosition, setSavingPosition] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
  }, []);

  // An override is only there until the server agrees: once the reloaded node sits
  // where it was dropped, the stored value is the truth again.
  useEffect(() => {
    if (!nodes.data) return;
    setMoved((current) => {
      let changed = false;
      const next = { ...current };
      for (const node of nodes.data ?? []) {
        const pending = next[node.id];
        if (pending && pending.x === node.x && pending.y === node.y) {
          delete next[node.id];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [nodes.data]);

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

  async function send(path: string, body: unknown, onDone: () => void, method: 'POST' | 'PUT' = 'POST') {
    setMessage('');
    try {
      const response = await apiFetch(path, { method, body: JSON.stringify(body) });
      if (response.ok) {
        onDone();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED' ? 'Your role cannot change diagrams.' : (problem.message ?? 'That did not work.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  /** Where a node is on screen: the pending position if it has one, otherwise the stored one. */
  function positionOf(node: Node): { x: number; y: number } {
    return moved[node.id] ?? { x: node.x, y: node.y };
  }

  async function savePosition(nodeId: string, x: number, y: number): Promise<void> {
    setSavingPosition(nodeId);
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/diagram-nodes/${nodeId}`, {
        method: 'PUT',
        body: JSON.stringify({ x, y }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot move nodes.'
            : (problem.message ?? 'Could not save the new position.'),
        );
        // The node goes back to where the server still has it.
        setMoved((current) => {
          const next = { ...current };
          delete next[nodeId];
          return next;
        });
        return;
      }
      nodes.reload();
    } catch {
      setMessage('The API did not answer, so the new position was not saved.');
    } finally {
      setSavingPosition('');
    }
  }

  function onNodePointerDown(event: React.PointerEvent<SVGGElement>, node: Node) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const svg = svgRef.current;
    if (!svg) return;
    const point = toUserUnits(svg, event.clientX, event.clientY);
    const current = positionOf(node);
    setDragging({ id: node.id, offsetX: point.x - current.x, offsetY: point.y - current.y });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onNodePointerMove(event: React.PointerEvent<SVGGElement>, node: Node) {
    if (!dragging || dragging.id !== node.id) return;
    const svg = svgRef.current;
    if (!svg) return;
    const point = toUserUnits(svg, event.clientX, event.clientY);
    const next = clampPosition(point.x - dragging.offsetX, point.y - dragging.offsetY);
    setMoved((current) => ({ ...current, [node.id]: next }));
  }

  function onNodePointerUp(event: React.PointerEvent<SVGGElement>, node: Node) {
    if (!dragging || dragging.id !== node.id) return;
    setDragging(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const next = moved[node.id];
    if (!next || (next.x === node.x && next.y === node.y)) return;
    void savePosition(node.id, next.x, next.y);
  }

  /** Arrow keys move the node too: a diagram only a mouse can arrange is one half the team cannot arrange. */
  function onNodeKeyDown(event: React.KeyboardEvent<SVGGElement>, node: Node) {
    const step = event.shiftKey ? NUDGE_STEP * 5 : NUDGE_STEP;
    const delta =
      event.key === 'ArrowLeft'
        ? { x: -step, y: 0 }
        : event.key === 'ArrowRight'
          ? { x: step, y: 0 }
          : event.key === 'ArrowUp'
            ? { x: 0, y: -step }
            : event.key === 'ArrowDown'
              ? { x: 0, y: step }
              : null;
    if (!delta) return;
    event.preventDefault();
    const current = positionOf(node);
    const next = clampPosition(current.x + delta.x, current.y + delta.y);
    setMoved((state) => ({ ...state, [node.id]: next }));
    // Holding an arrow key should not fire a request per key press.
    if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    nudgeTimer.current = setTimeout(() => void savePosition(node.id, next.x, next.y), NUDGE_SAVE_MS);
  }

  const nodeList = nodes.data ?? [];
  const edgeList = edges.data ?? [];
  const failure = customers.error || sites.error || diagrams.error || nodes.error || edges.error;
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;

  return (
    <>
      <PageHeader
        title="Diagrams"
        subtitle="A drawn topology of one site: nodes for the equipment, lines for what connects them."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            disabled={!siteId}
            aria-expanded={creating}
          >
            <IconPlus size={15} /> New diagram
          </button>
        }
      />

      {creating ? (
        <Card>
          <CardHead title="New diagram" sub={defaultSite ? `On ${defaultSite}` : 'Choose a site first.'} />
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = diagramName.trim();
                if (!trimmed || !siteId) return;
                void send('/api/v1/diagrams', { siteId, name: trimmed }, () => {
                  setDiagramName('');
                  setCreating(false);
                  diagrams.reload();
                });
              }}
            >
              <Field label="Name" htmlFor="diagram-name">
                <input
                  id="diagram-name"
                  className="input"
                  value={diagramName}
                  onChange={(event) => setDiagramName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Ground floor data"
                  autoFocus
                />
              </Field>
              <button type="submit" className="btn btn--primary" disabled={!siteId}>
                Add diagram
              </button>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <Filters
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search diagrams" />}
        active={[
          ...(defaultSite
            ? [
                {
                  key: 'site',
                  label: 'Site',
                  value: defaultSite,
                  onClear: () => setSiteId(''),
                },
              ]
            : []),
        ]}
        summary={<span className="small muted">{diagrams.busy ? 'Loading…' : `${(diagrams.data ?? []).length} shown`}</span>}
        panel={
          <>
            <Field label="Customer" htmlFor="customer">
              <EntityPicker
                id="customer"
                label="Customer"
                source={customers}
                value={customerId}
                onChange={(next) => {
                  setCustomerId(next);
                  setSiteId('');
                  setDiagramId('');
                }}
                emptyLabel="All customers"
              />
            </Field>
            <Field label="Site" htmlFor="site" hint="A diagram belongs to one site.">
              <EntityPicker
                id="site"
                label="Site"
                source={{ ...sites, data: siteOptions }}
                value={siteId}
                onChange={(next) => {
                  setSiteChosen(true);
                  setSiteId(next);
                  setDiagramId('');
                }}
                emptyLabel="Choose a site"
              />
            </Field>
            <Field label="Diagram" htmlFor="diagram">
              <Combobox
                id="diagram"
                label="Diagram"
                value={diagramId}
                onChange={setDiagramId}
                options={(diagrams.data ?? []).map((diagram) => ({ id: diagram.id, label: diagram.name }))}
                placeholder="Choose a diagram"
                loading={diagrams.busy}
              />
            </Field>
          </>
        }
      />

      <Card>
        <CardHead title="Diagrams" sub="Open one to draw or arrange it." />
        <ResourceAlerts resource={diagrams} what="diagrams" />
        {diagrams.busy ? (
          <LoadingState label="Loading diagrams" rows={2} />
        ) : (diagrams.data ?? []).length === 0 ? (
          <EmptyState
            icon={<IconDiagrams size={18} />}
            title="No diagrams on this site yet"
            action={
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)} disabled={!siteId}>
                <IconPlus size={15} /> Draw the first diagram
              </button>
            }
          >
            A diagram is where the topology is explained to a person: nodes for the equipment, lines for
            the connections.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Diagram</th>
                    <th scope="col">Description</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(diagrams.data ?? []).map((diagram) => (
                    <tr key={diagram.id}>
                      <th scope="row" data-label="Diagram">
                        {diagram.name}
                      </th>
                      <td data-label="Description" className="muted">
                        {diagram.description ?? '—'}
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          onClick={() => setDiagramId(diagram.id)}
                        >
                          {diagram.id === diagramId ? 'Open below' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={diagrams.page}
                atFirstPage={diagrams.atFirstPage}
                onNext={diagrams.next}
                onPrevious={diagrams.previous}
              />
            </div>
          </>
        )}
      </Card>

      {diagramId ? (
        <>
          <Card>
            <CardHead
              title="Canvas"
              sub="Drag a node to move it, or focus one and use the arrow keys (shift for bigger steps). The position is saved as you drop it."
              actions={
                <span className="small muted">{savingPosition ? 'Saving the new position…' : ''}</span>
              }
            />
            <CardBody tight>
              <svg
                ref={svgRef}
                role="img"
                aria-label="Diagram preview"
                width="100%"
                height="320"
                viewBox="0 0 640 320"
                style={{ display: 'block', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface-2)' }}
              >
                {edgeList.map((edge) => {
                  const from = nodeList.find((node) => node.id === edge.fromNodeId);
                  const to = nodeList.find((node) => node.id === edge.toNodeId);
                  if (!from || !to) return null;
                  const fromAt = positionOf(from);
                  const toAt = positionOf(to);
                  return (
                    <line
                      key={edge.id}
                      x1={fromAt.x + NODE_WIDTH / 2}
                      y1={fromAt.y + NODE_HEIGHT / 2}
                      x2={toAt.x + NODE_WIDTH / 2}
                      y2={toAt.y + NODE_HEIGHT / 2}
                      stroke="#94a3b8"
                      strokeWidth={1.5}
                      strokeDasharray={edge.kind === 'logical' ? '6 4' : undefined}
                    />
                  );
                })}
                {nodeList.map((node) => {
                  const at = positionOf(node);
                  const active = dragging?.id === node.id;
                  return (
                    <g
                      key={node.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`Node ${node.label}. Drag it, or use the arrow keys, to move it.`}
                      style={{ cursor: active ? 'grabbing' : 'grab', touchAction: 'none' }}
                      onPointerDown={(event) => onNodePointerDown(event, node)}
                      onPointerMove={(event) => onNodePointerMove(event, node)}
                      onPointerUp={(event) => onNodePointerUp(event, node)}
                      onPointerCancel={(event) => onNodePointerUp(event, node)}
                      onKeyDown={(event) => onNodeKeyDown(event, node)}
                    >
                      <rect
                        x={at.x}
                        y={at.y}
                        width={NODE_WIDTH}
                        height={NODE_HEIGHT}
                        rx={6}
                        fill={node.assetId ? '#e9f0ff' : '#ffffff'}
                        stroke={active ? '#2f6bff' : '#cbd5e1'}
                      />
                      <text x={at.x + 8} y={at.y + 24} fontSize="11" fill="#0d1521">
                        {node.label.length > 16 ? `${node.label.slice(0, 16)}…` : node.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <p className="small muted" style={{ marginTop: 8 }}>
                Blue nodes reference a canonical asset; white nodes are annotations. Documented only:
                nothing here is an observation or a simulation.
              </p>
            </CardBody>
          </Card>

          <div className="grid grid--2">
            <Card>
              <CardHead title="Add a node" sub="An asset node, or an annotation for something not yet catalogued." />
              <CardBody>
                <form
                  className="form-grid"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const trimmed = nodeLabel.trim();
                    if (!trimmed || !diagramId) return;
                    void send(
                      '/api/v1/diagram-nodes',
                      {
                        diagramId,
                        label: trimmed,
                        assetId: nodeAssetId || null,
                        shape: DIAGRAM_SHAPES[0],
                        x: Number(nodeX) || 0,
                        y: Number(nodeY) || 0,
                      },
                      () => {
                        setNodeLabel('');
                        nodes.reload();
                      },
                    );
                  }}
                >
                  <Field label="Label" htmlFor="node-label">
                    <input
                      id="node-label"
                      className="input"
                      value={nodeLabel}
                      onChange={(event) => setNodeLabel(event.target.value)}
                      maxLength={200}
                    />
                  </Field>
                  <Field label="Asset" htmlFor="node-asset">
                    <EntityPicker
                      id="node-asset"
                      label="Asset"
                      source={assets}
                      value={nodeAssetId}
                      onChange={setNodeAssetId}
                      nameOf={(asset) => `${asset.assetTag} ${asset.name}`}
                      emptyLabel="Annotation only"
                    />
                  </Field>
                  <Field label="X" htmlFor="node-x">
                    <input
                      id="node-x"
                      className="input"
                      value={nodeX}
                      onChange={(event) => setNodeX(event.target.value)}
                    />
                  </Field>
                  <Field label="Y" htmlFor="node-y">
                    <input
                      id="node-y"
                      className="input"
                      value={nodeY}
                      onChange={(event) => setNodeY(event.target.value)}
                    />
                  </Field>
                  <button type="submit" className="btn btn--primary">
                    Add node
                  </button>
                </form>
              </CardBody>
            </Card>

            <Card>
              <CardHead title="Connect two nodes" />
              <CardBody>
                <form
                  className="form-grid"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!fromNodeId || !toNodeId || !diagramId) return;
                    void send(
                      '/api/v1/diagram-edges',
                      { diagramId, fromNodeId, toNodeId, label: edgeLabel.trim() || null, kind: edgeKind },
                      () => {
                        setEdgeLabel('');
                        edges.reload();
                      },
                    );
                  }}
                >
                  <Field label="From" htmlFor="from">
                    <Combobox
                      id="from"
                      label="From node"
                      value={fromNodeId}
                      onChange={setFromNodeId}
                      options={nodeList.map((node) => ({ id: node.id, label: node.label }))}
                      placeholder="From…"
                    />
                  </Field>
                  <Field label="To" htmlFor="to">
                    <Combobox
                      id="to"
                      label="To node"
                      value={toNodeId}
                      onChange={setToNodeId}
                      options={nodeList.map((node) => ({ id: node.id, label: node.label }))}
                      placeholder="To…"
                    />
                  </Field>
                  <Field label="Label" htmlFor="edge-label">
                    <input
                      id="edge-label"
                      className="input"
                      value={edgeLabel}
                      onChange={(event) => setEdgeLabel(event.target.value)}
                      maxLength={200}
                      placeholder="Optional"
                    />
                  </Field>
                  <Field label="Kind" htmlFor="edge-kind">
                    <select
                      id="edge-kind"
                      className="select"
                      value={edgeKind}
                      onChange={(event) => setEdgeKind(event.target.value as EdgeKind)}
                    >
                      {EDGE_KINDS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <button type="submit" className="btn btn--primary" disabled={!fromNodeId || !toNodeId}>
                    Add connection
                  </button>
                </form>
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHead title="Nodes and connections" sub={`${nodeList.length} nodes · ${edgeList.length} connections`} />
            {nodeList.length === 0 ? (
              <EmptyState title="No nodes yet">
                Add the first node above; the canvas draws it where X and Y say.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Node</th>
                      <th scope="col">Shape</th>
                      <th scope="col">Position</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nodeList.map((node) => {
                      const at = positionOf(node);
                      return (
                        <tr key={node.id}>
                          <th scope="row" data-label="Node">
                            {node.label}
                          </th>
                          <td data-label="Shape">
                            <span className="badge">{node.shape}</span>
                          </td>
                          <td data-label="Position" className="mono muted">
                            {at.x}, {at.y}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {edgeList.length > 0 ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Connection</th>
                      <th scope="col">Kind</th>
                    </tr>
                  </thead>
                  <tbody>
                    {edgeList.map((edge) => (
                      <tr key={edge.id}>
                        <th scope="row" data-label="Connection">
                          {nodeList.find((node) => node.id === edge.fromNodeId)?.label ?? edge.fromNodeId}
                          <span className="muted"> ↔ </span>
                          {nodeList.find((node) => node.id === edge.toNodeId)?.label ?? edge.toNodeId}
                        </th>
                        <td data-label="Kind">
                          <span className="badge">{edge.kind}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
