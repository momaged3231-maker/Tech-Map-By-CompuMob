import { formatReportTime } from './report.clock';
import { countOf } from './report.words';
import type { ReportDocument, SiteReportDocument } from './report.types';

/**
 * Renders the report as a self-contained HTML document with print styles.
 *
 * Everything here is escaped. The document carries no scripts, no external
 * stylesheet, no font fetch and no image, so it prints the same offline and nothing
 * in it can phone home. Printing this page is still the quick export; the file
 * export is report.pdf.ts, which writes the PDF itself for the same reason.
 */
/**
 * The paperwork that goes with the site: what it is, what file, which version.
 * A site with none says so, rather than leaving the reader to wonder whether the
 * section was forgotten.
 */
function renderDocuments(documents: ReportDocument[]): string {
  if (documents.length === 0) return '<p class="muted">No documents are attached to this site.</p>';
  const rows = documents
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.title)}</td><td>${escapeHtml(humanize(item.kind))}</td>` +
        `<td>${escapeHtml(item.filename)}</td><td>v${item.version}</td>` +
        `<td>${escapeHtml(item.addedAt.slice(0, 10))}</td></tr>`,
    )
    .join('');
  return `<table><thead><tr><th>Title</th><th>Kind</th><th>File</th><th>Version</th><th>Added</th></tr></thead><tbody>${rows}</tbody></table>`;
}



/**
 * The work at this site: what was done, and what went wrong. Two short tables, each
 * row saying which project it belonged to, because that is the question a reader has
 * when they open a site report. A capped list says how many there are in all.
 */
function renderWork(work: SiteReportDocument['work']): string {
  const visits =
    work.visits.length === 0
      ? '<p class="muted">No visits are recorded for this site.</p>'
      : `<table><thead><tr><th>Day</th><th>Who</th><th>Project</th><th>What was done</th></tr></thead><tbody>${work.visits
          .map(
            (visit) =>
              `<tr><td>${escapeHtml(visit.performedOn)}</td><td>${escapeHtml(visit.technician)}</td>` +
              `<td>${visit.projectName ? escapeHtml(visit.projectName) : '<span class="muted">No project</span>'}</td>` +
              `<td>${escapeHtml(visit.summary)}</td></tr>`,
          )
          .join('')}</tbody></table>` +
        (work.visitsTotal > work.visits.length
          ? `<p class="muted">The last ${work.visits.length} of ${work.visitsTotal} visits.</p>`
          : '');

  const faults =
    work.faults.length === 0
      ? '<p class="muted">No faults are recorded for this site.</p>'
      : `<table><thead><tr><th>Opened</th><th>Symptom</th><th>Device</th><th>Project</th><th>State</th></tr></thead><tbody>${work.faults
          .map((fault) => {
            const device = fault.assetTag
              ? `${fault.assetTag}${fault.assetName ? ` ${fault.assetName}` : ''}`
              : 'The whole site';
            const state = fault.closedAt ? `Closed ${fault.closedAt.slice(0, 10)}` : 'Open';
            return (
              `<tr><td>${escapeHtml(fault.openedAt.slice(0, 10))}</td><td>${escapeHtml(fault.symptom)}</td>` +
              `<td>${escapeHtml(device)}</td>` +
              `<td>${fault.projectName ? escapeHtml(fault.projectName) : '<span class="muted">No project</span>'}</td>` +
              `<td>${escapeHtml(state)}</td></tr>`
            );
          })
          .join('')}</tbody></table>` +
        (work.faultsTotal > work.faults.length
          ? `<p class="muted">The last ${work.faults.length} of ${work.faultsTotal} faults.</p>`
          : '');

  return visits + faults;
}

export function renderSiteReportHtml(report: SiteReportDocument): string {
  const summary = [
    countOf(report.totals.assets, 'asset'),
    countOf(report.totals.interfaces, 'interface'),
    countOf(report.totals.addresses, 'address', 'addresses'),
    countOf(report.totals.segments, 'segment'),
    countOf(report.totals.connections, 'connection'),
  ].join(', ');
  const generated = formatReportTime(report.generatedAt);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(report.siteName)} - site documentation</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  /* The same ink and the same scale as the app, so a printed report and the screen it was
     generated from do not look like two products. It stays light and print-first: no card
     shadows, no background fill on the page, nothing that costs toner. */
  body { margin: 0; padding: 32px 40px 56px; font: 14px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #fff; }
  h1 { font-size: 24px; margin: 0 0 4px; letter-spacing: -0.015em; color: #1e3a5f; }
  h2 { font-size: 16px; margin: 32px 0 8px; padding-bottom: 6px; border-bottom: 1px solid #dbe3ec; color: #1e3a5f; }
  h3 { font-size: 14px; margin: 20px 0 6px; }
  p, li, td, th { font-size: 13px; }
  .meta { color: #475569; margin: 0 0 4px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 4px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #dbe3ec; vertical-align: top; }
  th { font-weight: 600; color: #475569; background: #f1f5f9; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  .muted { color: #475569; }
  .gaps { border: 1px solid #f2d59b; border-left: 4px solid #92400e; background: #fffbeb; padding: 12px 16px; border-radius: 6px; }
  .gaps h2 { margin-top: 0; border-bottom: 0; padding-bottom: 0; }
  .gaps ul { margin: 4px 0 12px 18px; padding: 0; }
  .empty { color: #15803d; }
  footer { margin-top: 40px; padding-top: 12px; border-top: 1px solid #dbe3ec; color: #475569; font-size: 12px; }
  @media print {
    body { padding: 0; }
    h2 { break-after: avoid; }
    table { break-inside: auto; }
    tr { break-inside: avoid; }
    .gaps { break-inside: avoid; }
    @page { margin: 16mm; }
  }
</style>
</head>
<body>
<h1>${escapeHtml(report.siteName)}</h1>
<p class="meta">${escapeHtml(report.customerName)}</p>
<p class="meta">Site documentation, generated ${escapeHtml(generated)}</p>
<p class="meta">${escapeHtml(summary)}</p>

<section class="gaps">
<h2>What this document does not cover</h2>
<p class="muted">These are the gaps in the record at the time it was generated. They are listed here so the document is read for what it is, not for what it looks like.</p>
${gapList('Assets with no interface recorded', report.gaps.undocumentedAssets)}
${gapList('Interfaces with no address recorded', report.gaps.interfacesWithoutAddresses)}
${gapList('Segments with no members', report.gaps.segmentsWithoutMembers)}
${gapList('Connections with fewer than two ends', report.gaps.connectionsWithoutTwoEnds)}
</section>

<h2>Assets</h2>
${report.assets.length === 0 ? '<p class="muted">No assets recorded for this site.</p>' : report.assets.map(renderAsset).join('\n')}

<h2>Networks and segments</h2>
${
  report.segments.length === 0
    ? '<p class="muted">No segments recorded for this site.</p>'
    : `<table>
<thead><tr><th>Network</th><th>Segment</th><th>CIDR</th><th>Gateway</th><th>VLAN</th><th>Members</th></tr></thead>
<tbody>
${report.segments
  .map(
    (segment) => `<tr><td>${escapeHtml(segment.networkName)}</td><td>${escapeHtml(segment.name)}</td><td><code>${escapeHtml(segment.cidr)}</code></td><td>${segment.gateway ? `<code>${escapeHtml(segment.gateway)}</code>` : '<span class="muted">not recorded</span>'}</td><td>${segment.vlan ? `${segment.vlan.number}${segment.vlan.name ? ` ${escapeHtml(segment.vlan.name)}` : ''}` : '<span class="muted">none</span>'}</td><td>${segment.memberCount}</td></tr>`,
  )
  .join('\n')}
</tbody>
</table>`
}

<h2>Documents</h2>
${renderDocuments(report.documents)}
<h2>Work</h2>
${renderWork(report.work)}
<h2>Documented connections</h2>
${
  report.connections.length === 0
    ? '<p class="muted">No connections recorded for this site.</p>'
    : `<table>
<thead><tr><th>Connection</th><th>Kind</th><th>Ends</th></tr></thead>
<tbody>
${report.connections
  .map(
    (connection) => `<tr><td>${escapeHtml(connection.label)}</td><td>${escapeHtml(humanize(connection.kind))}</td><td>${connection.endpoints.map((end) => escapeHtml(end)).join(' &harr; ') || '<span class="muted">no ends recorded</span>'}</td></tr>`,
  )
  .join('\n')}
</tbody>
</table>`
}

<footer>Prepared from the site record. Anything not listed here was not recorded at the time of generation.</footer>
</body>
</html>
`;
}

function renderAsset(asset: SiteReportDocument['assets'][number]): string {
  const model = [asset.manufacturer, asset.model].filter(Boolean).join(' ');
  const where = asset.location ? ` &middot; ${escapeHtml(asset.location)}` : '';
  return `<h3>${escapeHtml(asset.assetTag)} &middot; ${escapeHtml(asset.name)}</h3>
<p class="muted">${escapeHtml(humanize(asset.status))}${model ? ` &middot; ${escapeHtml(model)}` : ''}${where}</p>
${
  asset.interfaces.length === 0
    ? '<p class="muted">No interfaces recorded.</p>'
    : `<table>
<thead><tr><th>Interface</th><th>Kind</th><th>MAC</th><th>Addresses</th></tr></thead>
<tbody>
${asset.interfaces
  .map(
    (iface) => `<tr><td>${escapeHtml(iface.name)}</td><td>${escapeHtml(humanize(iface.kind))}</td><td>${iface.macAddress ? `<code>${escapeHtml(iface.macAddress)}</code>` : '<span class="muted">not recorded</span>'}</td><td>${iface.addresses.length === 0 ? '<span class="muted">not recorded</span>' : iface.addresses.map((address) => `<code>${escapeHtml(address.address)}</code>${address.primary ? ' <span class="muted">primary</span>' : ''}`).join('<br />')}</td></tr>`,
  )
  .join('\n')}
</tbody>
</table>`
}`;
}

function gapList(title: string, items: string[]): string {
  if (items.length === 0) {
    return `<p class="empty">${escapeHtml(title)}: none.</p>`;
  }
  return `<h3>${escapeHtml(title)} (${items.length})</h3>
<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

/** Turns a stored enum into the words a client reads: in_service -> In service. */
export function humanize(value: string): string {
  const spaced = value.replace(/_/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Escapes text for HTML. The report is the one place a name can carry markup into a client's inbox. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
