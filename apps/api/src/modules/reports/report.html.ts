import type { ReportDocument, SiteReportDocument } from './report.types';

/**
 * Renders the report as a self-contained HTML document with print styles.
 *
 * Everything here is escaped. The document carries no scripts, no external
 * stylesheet, no font fetch and no image, so it prints the same offline and nothing
 * in it can phone home. A client can print to PDF from the browser; that is the
 * export, and it is why there is no PDF library in the dependency tree.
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
 * The report is read by people in Cairo, so it says the time they will recognise.
 * The stored timestamp stays UTC ISO; only the rendering is localised, and the zone
 * is printed next to it so nobody has to guess which clock a report is on.
 */
const CAIRO_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function renderSiteReportHtml(report: SiteReportDocument): string {
  const summary = `${report.totals.assets} assets, ${report.totals.interfaces} interfaces, ${report.totals.addresses} addresses, ${report.totals.segments} segments, ${report.totals.connections} connections`;
  const generated = `${CAIRO_CLOCK.format(new Date(report.generatedAt))} (Africa/Cairo)`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(report.siteName)} - site documentation</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 40px 56px; font: 14px/1.5 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111827; background: #fff; }
  h1 { font-size: 24px; margin: 0 0 4px; letter-spacing: -0.01em; }
  h2 { font-size: 16px; margin: 32px 0 8px; padding-bottom: 6px; border-bottom: 1px solid #e5e7eb; }
  h3 { font-size: 14px; margin: 20px 0 6px; }
  p, li, td, th { font-size: 13px; }
  .meta { color: #4b5563; margin: 0 0 4px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 4px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  th { font-weight: 600; color: #374151; background: #f9fafb; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  .muted { color: #6b7280; }
  .gaps { border: 1px solid #fde68a; background: #fffbeb; padding: 12px 16px; border-radius: 6px; }
  .gaps h2 { margin-top: 0; border-bottom: 0; padding-bottom: 0; }
  .gaps ul { margin: 4px 0 12px 18px; padding: 0; }
  .empty { color: #065f46; }
  footer { margin-top: 40px; padding-top: 12px; border-top: 1px solid #e5e7eb; color: #6b7280; font-size: 12px; }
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
  return `<h3>${escapeHtml(asset.assetTag)} &middot; ${escapeHtml(asset.name)}</h3>
<p class="muted">${escapeHtml(humanize(asset.status))}${model ? ` &middot; ${escapeHtml(model)}` : ''}</p>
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
