import type { SiteReportDocument } from './report.types';
import { formatReportTime } from './report.clock';
import { countOf } from './report.words';

/**
 * The site report as a PDF file, written by hand.
 *
 * The document is headings, rows of text and a footer: that is the part of PDF that
 * is small and settled (a page tree, two of the base-14 fonts, and one content
 * stream per page). A library would bring layout this report does not use, and it
 * would widen the dependency and audit surface of the whole API for one export.
 *
 * Everything written here is text, so the file carries no scripts, no images, no
 * external font and no link: it renders the same in every reader, and opening it
 * cannot reach the network.
 */

const PAGE_WIDTH = 595.28; // A4, in points
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 48;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 64;

/** Helvetica's average glyph width, near enough for wrapping prose at these sizes. */
const AVERAGE_GLYPH_WIDTH = 0.5;

interface TextLine {
  text: string;
  size: number;
  bold: boolean;
  spaceBefore: number;
}

function humanize(value: string): string {
  const spaced = value.replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function buildLines(report: SiteReportDocument): TextLine[] {
  const lines: TextLine[] = [];
  const add = (text: string, size = 9, bold = false, spaceBefore = 0): void => {
    lines.push({ text, size, bold, spaceBefore });
  };

  add(report.siteName, 18, true);
  add(`Customer: ${report.customerName}`, 10, false, 4);
  add(`Generated: ${formatReportTime(report.generatedAt)}`, 9, false, 2);

  const { totals } = report;
  add(
    `Summary: ${[
      countOf(totals.assets, 'asset'),
      countOf(totals.interfaces, 'interface'),
      countOf(totals.addresses, 'address', 'addresses'),
      countOf(totals.segments, 'segment'),
      countOf(totals.connections, 'connection'),
      countOf(totals.documents, 'document'),
      countOf(totals.gaps, 'gap'),
    ].join(', ')}`,
    9,
    false,
    6,
  );

  add('Documents', 13, true, 16);
  if (report.documents.length === 0) {
    add('No documents are attached to this site.', 9);
  } else {
    for (const document of report.documents) {
      add(
        `${document.title} - ${humanize(document.kind)} - ${document.filename} - v${document.version} - ` +
          `added ${document.addedAt.slice(0, 10)}`,
        9,
      );
    }
  }

  add('Assets', 13, true, 16);
  if (report.assets.length === 0) {
    add('No assets are recorded for this site.', 9);
  }
  for (const asset of report.assets) {
    add(`${asset.assetTag} - ${asset.name} (${humanize(asset.status)})`, 10, true, 8);
    const make = [asset.manufacturer, asset.model].filter((part): part is string => Boolean(part)).join(' ');
    if (make) add(make, 9);
    if (asset.interfaces.length === 0) add('No interfaces recorded.', 9);
    for (const iface of asset.interfaces) {
      const mac = iface.macAddress ? ` - ${iface.macAddress}` : '';
      add(`  ${iface.name} (${humanize(iface.kind)})${mac}`, 9);
      if (iface.addresses.length === 0) add('    No address recorded.', 9);
      for (const address of iface.addresses) {
        add(`    ${address.address}${address.primary ? ' (primary)' : ''}`, 9);
      }
    }
  }

  add('Segments', 13, true, 16);
  if (report.segments.length === 0) {
    add('No segments are recorded for this site.', 9);
  }
  for (const segment of report.segments) {
    const gateway = segment.gateway ? ` - gateway ${segment.gateway}` : '';
    const vlan = segment.vlan ? ` - VLAN ${segment.vlan.number} ${segment.vlan.name}` : '';
    const members = `${segment.memberCount} ${segment.memberCount === 1 ? 'member' : 'members'}`;
    add(`${segment.networkName} / ${segment.name} - ${segment.cidr}${gateway}${vlan} - ${members}`, 9);
  }

  add('Connections', 13, true, 16);
  if (report.connections.length === 0) {
    add('No connections are recorded for this site.', 9);
  }
  for (const connection of report.connections) {
    const ends = connection.endpoints.length > 0 ? connection.endpoints.join(' <-> ') : 'no end recorded';
    add(`${connection.label} (${humanize(connection.kind)}): ${ends}`, 9);
  }

  add('Gaps', 13, true, 16);
  const { gaps } = report;
  const gapLines = [
    ...gaps.undocumentedAssets.map((tag) => `Asset with no interface: ${tag}`),
    ...gaps.interfacesWithoutAddresses.map((name) => `Interface with no address: ${name}`),
    ...gaps.segmentsWithoutMembers.map((name) => `Segment with no members: ${name}`),
    ...gaps.connectionsWithoutTwoEnds.map((label) => `Connection with fewer than two ends: ${label}`),
  ];
  if (gapLines.length === 0) {
    add('Nothing missing was found in what this report covers.', 9);
  }
  for (const line of gapLines) add(line, 9);

  return lines;
}

/** Wraps one logical line into the physical lines a page can hold. */
function wrapText(text: string, size: number, width: number): string[] {
  const maxCharacters = Math.max(8, Math.floor(width / (size * AVERAGE_GLYPH_WIDTH)));
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const physical: string[] = [];
  let current = '';

  const flush = (): void => {
    if (current.length > 0) physical.push(current);
    current = '';
  };

  for (const word of words) {
    let remaining = word;
    while (remaining.length > maxCharacters) {
      flush();
      physical.push(remaining.slice(0, maxCharacters));
      remaining = remaining.slice(maxCharacters);
    }
    if (current.length === 0) {
      current = remaining;
    } else if (current.length + 1 + remaining.length <= maxCharacters) {
      current += ` ${remaining}`;
    } else {
      flush();
      current = remaining;
    }
  }
  flush();
  return physical.length > 0 ? physical : [''];
}

/**
 * Escapes a string for a PDF literal string.
 *
 * Latin-1 is written as an octal escape, which WinAnsiEncoding reads back as the
 * character it is, so an accented name in a site report survives the round trip. A
 * character outside that range becomes "?", because the report's two fonts cannot
 * draw it and a missing glyph in the middle of a name reads as corruption.
 */
function escapeText(value: string): string {
  let out = '';
  for (const character of value) {
    const code = character.codePointAt(0) ?? 63;
    if (character === '(') out += '\\(';
    else if (character === ')') out += '\\)';
    else if (character === '\\') out += '\\\\';
    else if (code < 32 || code === 127) out += ' ';
    else if (code < 127) out += character;
    else if (code <= 255) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += '?';
  }
  return out;
}

function textOperator(text: string, size: number, bold: boolean, y: number): string {
  const font = bold ? '/F2' : '/F1';
  return `BT ${font} ${size} Tf 1 0 0 1 ${MARGIN_X} ${y.toFixed(2)} Tm (${escapeText(text)}) Tj ET`;
}

/** Lays the report out into page content streams, breaking a page when it fills. */
function paginate(lines: TextLine[], footer: string): string[] {
  const usableWidth = PAGE_WIDTH - MARGIN_X * 2;
  const pages: string[][] = [];
  let current: string[] = [];
  let y = PAGE_HEIGHT - MARGIN_TOP;

  const startPage = (): void => {
    current = [];
    pages.push(current);
    y = PAGE_HEIGHT - MARGIN_TOP;
  };
  startPage();

  for (const line of lines) {
    for (const physical of wrapText(line.text, line.size, usableWidth)) {
      const height = line.size * 1.35;
      if (y - height - line.spaceBefore < MARGIN_BOTTOM) startPage();
      y -= line.spaceBefore;
      current.push(textOperator(physical, line.size, line.bold, y));
      y -= height;
    }
  }

  const total = pages.length;
  return pages.map((operators, index) => {
    const footerText = `${footer} - page ${index + 1} of ${total}`;
    return `${operators.join('\n')}\n${textOperator(footerText, 8, false, MARGIN_BOTTOM / 2)}`;
  });
}

export function renderSiteReportPdf(report: SiteReportDocument): Buffer {
  const contents = paginate(buildLines(report), `${report.siteName} site documentation`);

  const objects: string[] = [];
  const kids: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  contents.forEach((content, index) => {
    const pageObject = 5 + index * 2;
    const contentObject = pageObject + 1;
    kids.push(`${pageObject} 0 R`);
    objects[pageObject] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObject} 0 R >>`;
    objects[contentObject] =
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  });

  objects[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${contents.length} >>`;

  const chunks: Buffer[] = [];
  let offset = 0;
  const write = (text: string): void => {
    const bytes = Buffer.from(text, 'latin1');
    chunks.push(bytes);
    offset += bytes.length;
  };

  // The second line marks the file as binary, which is what a transfer agent needs
  // to leave it alone.
  write('%PDF-1.4\n');
  write('%\u00e2\u00e3\u00cf\u00d3\n');

  const count = objects.length;
  const offsets: number[] = [];
  for (let index = 1; index < count; index += 1) {
    offsets[index] = offset;
    write(`${index} 0 obj\n${objects[index] ?? ''}\nendobj\n`);
  }

  const xrefOffset = offset;
  write(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let index = 1; index < count; index += 1) {
    write(`${String(offsets[index] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  write(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(chunks);
}

/** A filename a person can recognise in a downloads folder. */
export function siteReportPdfFilename(report: SiteReportDocument): string {
  const slug = report.siteName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `site-report-${slug || 'site'}.pdf`;
}
