'use client';

import { useEffect, useState } from 'react';
import { DIAGRAM_SHAPES, EDGE_KINDS, type DiagramShape, type EdgeKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, useApi, usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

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

export default function DiagramsPage() {
  const customers = useApi<Customer[]>('/api/v1/customers?limit=100');
  const [customerId, setCustomerId] = useState('');
  const sites = useApi<Site[]>(customerId ? `/api/v1/sites?customerId=${customerId}&limit=100` : null);
  const [siteId, setSiteId] = useState('');
  const [query, setQuery] = useState('');
  const diagrams = usePagedApi<Diagram>(
    siteId ? `/api/v1/diagrams?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );
  const assets = useApi<Asset[]>(siteId ? `/api/v1/assets?siteId=${siteId}&limit=100` : null);

  const [diagramId, setDiagramId] = useState('');
  const nodes = usePagedApi<Node>(diagramId ? `/api/v1/diagram-nodes?diagramId=${diagramId}` : null);
  const edges = usePagedApi<Edge>(diagramId ? `/api/v1/diagram-edges?diagramId=${diagramId}` : null);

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

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

  async function send(path: string, body: unknown, onDone: () => void) {
    setMessage('');
    try {
      const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      if (response.status === 201) {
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

  const nodeList = nodes.data ?? [];
  const edgeList = edges.data ?? [];
  const failure = customers.error || sites.error || diagrams.error || nodes.error || edges.error;

  return (
    <main>
      <h1>Diagrams</h1>

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          <button
            type="button"
            onClick={() => {
              customers.reload();
              sites.reload();
              diagrams.reload();
              nodes.reload();
              edges.reload();
            }}
          >
            Try again
          </button>
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <p>
        <label htmlFor="customer">Customer</label>{' '}
        <select
          id="customer"
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value);
            setSiteId('');
            setDiagramId('');
          }}
        >
          {(customers.data ?? []).map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="site">Site</label>{' '}
        <select
          id="site"
          value={siteId}
          onChange={(event) => {
            setSiteId(event.target.value);
            setDiagramId('');
          }}
        >
          {(sites.data ?? []).map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="diagram">Diagram</label>{' '}
        <select id="diagram" value={diagramId} onChange={(event) => setDiagramId(event.target.value)}>
          <option value="">Choose…</option>
          {(diagrams.data ?? []).map((diagram) => (
            <option key={diagram.id} value={diagram.id}>
              {diagram.name}
            </option>
          ))}
        </select>
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = diagramName.trim();
          if (!trimmed || !siteId) return;
          void send('/api/v1/diagrams', { siteId, name: trimmed }, () => {
            setDiagramName('');
            diagrams.reload();
          });
        }}
      >
        <label htmlFor="diagram-name">New diagram</label>{' '}
        <input id="diagram-name" value={diagramName} onChange={(event) => setDiagramName(event.target.value)} maxLength={200} />{' '}
        <button type="submit">Add</button>
      </form>

      {diagramId ? (
        <>
          <svg
            role="img"
            aria-label="Diagram preview"
            width="100%"
            height="320"
            viewBox="0 0 640 320"
            style={{ border: '1px solid #d4d4d8', background: '#fafafa' }}
          >
            {edgeList.map((edge) => {
              const from = nodeList.find((node) => node.id === edge.fromNodeId);
              const to = nodeList.find((node) => node.id === edge.toNodeId);
              if (!from || !to) return null;
              return (
                <line
                  key={edge.id}
                  x1={from.x + NODE_WIDTH / 2}
                  y1={from.y + NODE_HEIGHT / 2}
                  x2={to.x + NODE_WIDTH / 2}
                  y2={to.y + NODE_HEIGHT / 2}
                  stroke="#3f3f46"
                  strokeWidth={1.5}
                  strokeDasharray={edge.kind === 'logical' ? '6 4' : undefined}
                />
              );
            })}
            {nodeList.map((node) => (
              <g key={node.id}>
                <rect
                  x={node.x}
                  y={node.y}
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx={4}
                  fill={node.assetId ? '#e0f2fe' : '#ffffff'}
                  stroke="#3f3f46"
                />
                <text x={node.x + 8} y={node.y + 24} fontSize="11" fill="#18181b">
                  {node.label.length > 16 ? `${node.label.slice(0, 16)}…` : node.label}
                </text>
              </g>
            ))}
          </svg>
          <p>
            <small>
              Blue nodes reference a canonical asset; white nodes are annotations. Documented only: nothing here is an
              observation or a simulation.
            </small>
          </p>

          <form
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
            <label htmlFor="node-label">New node</label>{' '}
            <input id="node-label" value={nodeLabel} onChange={(event) => setNodeLabel(event.target.value)} maxLength={200} />{' '}
            <select aria-label="Asset" value={nodeAssetId} onChange={(event) => setNodeAssetId(event.target.value)}>
              <option value="">Annotation only</option>
              {(assets.data ?? []).map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.assetTag} {asset.name}
                </option>
              ))}
            </select>{' '}
            <input aria-label="X" value={nodeX} onChange={(event) => setNodeX(event.target.value)} style={{ width: '4rem' }} />{' '}
            <input aria-label="Y" value={nodeY} onChange={(event) => setNodeY(event.target.value)} style={{ width: '4rem' }} />{' '}
            <button type="submit">Add node</button>
          </form>

          <form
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
            <label htmlFor="from">Connect</label>{' '}
            <select id="from" value={fromNodeId} onChange={(event) => setFromNodeId(event.target.value)}>
              <option value="">From…</option>
              {nodeList.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>{' '}
            <select aria-label="To" value={toNodeId} onChange={(event) => setToNodeId(event.target.value)}>
              <option value="">To…</option>
              {nodeList.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>{' '}
            <input aria-label="Connection label" value={edgeLabel} onChange={(event) => setEdgeLabel(event.target.value)} maxLength={200} />{' '}
            <select aria-label="Connection kind" value={edgeKind} onChange={(event) => setEdgeKind(event.target.value as EdgeKind)}>
              {EDGE_KINDS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Add connection</button>
          </form>

          <h2>Nodes</h2>
          {nodeList.length === 0 ? (
            <p>No nodes yet.</p>
          ) : (
            <ul>
              {nodeList.map((node) => (
                <li key={node.id}>
                  {node.label} <small>({node.shape}, {node.x}, {node.y})</small>
                </li>
              ))}
            </ul>
          )}

          <h2>Connections</h2>
          {edgeList.length === 0 ? (
            <p>No connections yet.</p>
          ) : (
            <ul>
              {edgeList.map((edge) => (
                <li key={edge.id}>
                  {nodeList.find((node) => node.id === edge.fromNodeId)?.label ?? edge.fromNodeId} to{' '}
                  {nodeList.find((node) => node.id === edge.toNodeId)?.label ?? edge.toNodeId}{' '}
                  <small>({edge.kind})</small>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <p>
        <a href="/assets">Assets</a> · <a href="/documents">Documents</a> · <a href="/sites">Sites</a>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={diagrams.page} atFirstPage={diagrams.atFirstPage} onNext={diagrams.next} onPrevious={diagrams.previous} />
      <Pager page={nodes.page} atFirstPage={nodes.atFirstPage} onNext={nodes.next} onPrevious={nodes.previous} />
      <Pager page={edges.page} atFirstPage={edges.atFirstPage} onNext={edges.next} onPrevious={edges.previous} />
    </main>
  );
}
