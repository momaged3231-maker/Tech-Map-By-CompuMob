import { renderSiteReportPdf, siteReportPdfFilename } from './report.pdf';
import type { ReportAsset, SiteReportDocument } from './report.types';

const asset: ReportAsset = {
  assetTag: 'SW-01',
  name: 'Core switch',
  status: 'active',
  manufacturer: 'Cisco',
  model: 'C9300-48P',
  interfaces: [
    {
      name: 'Gi0/1',
      kind: 'ethernet',
      macAddress: '00:1c:0e:aa:bb:cc',
      addresses: [{ address: '10.20.30.2', primary: true }],
    },
  ],
};

function report(overrides: Partial<SiteReportDocument> = {}): SiteReportDocument {
  return {
    siteName: 'Cairo HQ (main building)',
    customerName: 'Nile Logistics',
    generatedAt: '2026-12-23T19:00:00.000Z',
    assets: [asset],
    segments: [
      {
        networkName: 'HQ core',
        name: 'Users',
        cidr: '10.20.30.0/24',
        gateway: '10.20.30.1',
        vlan: { number: 30, name: 'Users' },
        memberCount: 1,
      },
    ],
    connections: [{ label: 'Uplink to ISP', kind: 'fibre', endpoints: ['SW-01 Gi0/48', 'ISP ONT'] }],
    documents: [
      {
        title: 'Floor plan',
        kind: 'floor_plan',
        filename: 'level-2.pdf',
        version: 2,
        addedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    gaps: {
      undocumentedAssets: [],
      interfacesWithoutAddresses: [],
      segmentsWithoutMembers: [],
      connectionsWithoutTwoEnds: [],
    },
    totals: { assets: 1, interfaces: 1, addresses: 1, segments: 1, connections: 1, documents: 1, gaps: 0 },
    ...overrides,
  };
}

/** The bytes read back as the single-byte text a PDF is made of. */
function asText(bytes: Buffer): string {
  return bytes.toString('latin1');
}

describe('renderSiteReportPdf', () => {
  it('writes a file a reader can open: header, xref at the offset it names, and an end marker', () => {
    const text = asText(renderSiteReportPdf(report()));

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

    const startxref = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    expect(Number.isInteger(startxref)).toBe(true);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    // Every object the cross-reference table claims exists, and the trailer agrees.
    const declared = Number(/\/Size (\d+)/.exec(text)?.[1]);
    const written = text.match(/^\d+ 0 obj$/gm) ?? [];
    expect(written).toHaveLength(declared - 1);

    // The offsets in the table point at the objects, not at nothing.
    const table = /xref\n0 (\d+)\n([\s\S]*?)trailer/.exec(text);
    const entries = (table?.[2] ?? '').trimEnd().split('\n').slice(1);
    entries.forEach((entry, index) => {
      const offset = Number(entry.slice(0, 10));
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it('carries the report text, with a name that has brackets in it kept whole', () => {
    const text = asText(renderSiteReportPdf(report()));

    expect(text).toContain('Cairo HQ \\(main building\\)');
    expect(text).toContain('Nile Logistics');
    expect(text).toContain('10.20.30.2 \\(primary\\)');
    // The stored UTC time is rendered on the clock the reader is on.
    expect(text).toContain('23 Dec 2026, 21:00 \\(Africa/Cairo\\)');
  });

  it('says one address, not one addresses', () => {
    const text = asText(renderSiteReportPdf(report()));
    expect(text).toContain('1 address,');
    expect(text).not.toContain('1 addresses');
  });

  it('adds a page when the content no longer fits, and numbers each page', () => {
    const many: ReportAsset[] = Array.from({ length: 60 }, (_unused, index) => ({
      ...asset,
      assetTag: `SW-${index + 1}`,
      name: `Switch ${index + 1}`,
    }));
    const text = asText(renderSiteReportPdf(report({ assets: many, totals: { ...report().totals, assets: 60 } })));

    const pages = text.match(/MediaBox/g) ?? [];
    expect(pages.length).toBeGreaterThan(1);
    expect(text).toContain('page 1 of ' + pages.length);
    expect(text).toContain(`page ${pages.length} of ${pages.length}`);
  });

  it('is text only: no script, no remote reference, nothing to execute', () => {
    const text = asText(renderSiteReportPdf(report()));
    expect(text).not.toContain('/JavaScript');
    expect(text).not.toContain('/OpenAction');
    expect(text).not.toContain('/URI');
    expect(text).not.toContain('http');
  });

  it('names the file after the site', () => {
    expect(siteReportPdfFilename(report())).toBe('site-report-cairo-hq-main-building.pdf');
    expect(siteReportPdfFilename(report({ siteName: '***' }))).toBe('site-report-site.pdf');
  });
});
