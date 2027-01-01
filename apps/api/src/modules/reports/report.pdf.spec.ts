import { renderSiteReportPdf, siteReportPdfFilename } from './report.pdf';
import type { ReportAsset, SiteReportDocument } from './report.types';

const asset: ReportAsset = {
  assetTag: 'SW-01',
  name: 'Core switch',
  status: 'active',
  category: 'switch',
  specs: { port_count: 48, poe_budget_w: 740 },
  manufacturer: 'Cisco',
  model: 'C9300-48P',
  location: 'Rack A',
  provenance: 'documented',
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
    channels: [],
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
    work: {
      visits: [
        { performedOn: '2026-12-22', technician: 'tech@compumob.test', summary: 'Replaced the injector.', projectName: 'Cairo HQ refresh' },
      ],
      visitsTotal: 1,
      faults: [
        {
          openedAt: '2026-12-21T08:00:00.000Z',
          closedAt: null,
          symptom: 'Lobby camera stopped answering',
          assetTag: 'CAM-01',
          assetName: 'Lobby camera',
          projectName: null,
        },
      ],
      faultsTotal: 1,
    },
    gaps: {
      undocumentedAssets: [],
      interfacesWithoutAddresses: [],
      segmentsWithoutMembers: [],
      connectionsWithoutTwoEnds: [],
    },
    totals: { assets: 1, cameras: 0, channels: 0, interfaces: 1, addresses: 1, segments: 1, connections: 1, documents: 1, gaps: 0 },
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

    const declared = Number(/\/Size (\d+)/.exec(text)?.[1]);
    const written = text.match(/^\d+ 0 obj$/gm) ?? [];
    expect(written).toHaveLength(declared - 1);

    const table = /xref\n0 (\d+)\n([\s\S]*?)trailer/.exec(text);
    const entries = (table?.[2] ?? '').trimEnd().split('\n').slice(1);
    entries.forEach((entry, index) => {
      const offset = Number(entry.slice(0, 10));
      expect(text.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it('carries the site and the customer, with brackets in a name kept whole', () => {
    const text = asText(renderSiteReportPdf(report()));
    expect(text).toContain('Cairo HQ \\(main building\\)');
    expect(text).toContain('Nile Logistics');
  });

  it('says one camera, not one cameras', () => {
    const text = asText(renderSiteReportPdf(report({ totals: { ...report().totals, cameras: 1 } })));
    expect(text).toContain('1 camera');
    expect(text).not.toContain('1 cameras');
  });

  it('numbers every page and puts the brand band on each one', () => {
    const many: ReportAsset[] = Array.from({ length: 60 }, (_unused, index) => ({
      ...asset,
      assetTag: `SW-${index + 1}`,
      name: `Switch ${index + 1}`,
    }));
    const text = asText(renderSiteReportPdf(report({ assets: many, totals: { ...report().totals, assets: 60 } })));

    const pages = text.match(/MediaBox/g) ?? [];
    expect(pages.length).toBeGreaterThan(1);
    expect(text).toContain(`Page 1 of ${pages.length}`);
    expect(text).toContain(`Page ${pages.length} of ${pages.length}`);
    const bands = text.match(/TechMap by Compu Mob/g) ?? [];
    expect(bands).toHaveLength(pages.length);
  });

  it('repeats the table header on the page a long table continues onto', () => {
    const many: ReportAsset[] = Array.from({ length: 80 }, (_unused, index) => ({
      ...asset,
      assetTag: `SW-${index + 1}`,
      name: `Switch ${index + 1}`,
    }));
    const text = asText(renderSiteReportPdf(report({ assets: many, totals: { ...report().totals, assets: 80 } })));
    // The section heading is written once; the table's own header row is drawn again
    // on every page the table runs onto, which is the point of the layout.
    expect((text.match(/Switches/g) ?? []).length).toBe(1);
    expect((text.match(/\(TAG\) Tj/g) ?? []).length).toBeGreaterThan(1);
  });

  it('lays the cameras out against their recorder channels', () => {
    const text = asText(
      renderSiteReportPdf(
        report({
          channels: [
            { nvrTag: 'NVR-01', nvrName: 'Rack recorder', channelNumber: 1, cameraTag: 'CAM-01', cameraName: 'Gate' },
            { nvrTag: 'NVR-01', nvrName: 'Rack recorder', channelNumber: 2, cameraTag: null, cameraName: null },
          ],
          totals: { ...report().totals, channels: 2 },
        }),
      ),
    );
    expect(text).toContain('CAM-01');
    expect(text).toContain('Unassigned');
    expect(text).toContain('Rack recorder');
  });

  it('never cuts a recorded value short, so a client reads "Not recorded" whole', () => {
    const camera: ReportAsset = {
      assetTag: 'CAM-01',
      name: 'Gate camera',
      status: 'in_service',
      category: 'camera',
      specs: {},
      manufacturer: null,
      model: null,
      location: null,
      provenance: 'documented',
      interfaces: [],
    };
    const text = asText(
      renderSiteReportPdf(
        report({
          assets: [camera],
          channels: [
            { nvrTag: 'NVR-01', nvrName: 'Rack recorder', channelNumber: 1, cameraTag: 'CAM-01', cameraName: 'Gate camera' },
          ],
          totals: { ...report().totals, assets: 1, cameras: 1, channels: 1 },
        }),
      ),
    );
    expect(text).toContain('Not recorded');
    expect(text).not.toContain('Not reco...');
    expect(text).not.toContain('...');
  });

  it('writes each camera as a block that names the recorder channel it sits on', () => {
    const camera: ReportAsset = {
      assetTag: 'CAM-01',
      name: 'Gate camera',
      status: 'in_service',
      category: 'camera',
      specs: { resolution: '4 MP', lens: '2.8 mm' },
      manufacturer: null,
      model: null,
      location: null,
      provenance: 'documented',
      interfaces: [],
    };
    const text = asText(
      renderSiteReportPdf(
        report({
          assets: [camera],
          channels: [
            { nvrTag: 'NVR-01', nvrName: 'Rack recorder', channelNumber: 1, cameraTag: 'CAM-01', cameraName: 'Gate camera' },
          ],
          totals: { ...report().totals, assets: 1, cameras: 1, channels: 1 },
        }),
      ),
    );
    expect(text).toContain('CAM-01  Gate camera  -  On NVR-01 ch 1');
    expect(text).toContain('Resolution: 4 MP');
    expect(text).toContain('Firmware version: Not recorded');
    // Lens and Night / IR range were retired on 2026-12-29: the value is still stored on
    // the asset, and the document no longer asks a client to read it.
    expect(text).not.toContain('Lens:');
    expect(text).not.toContain('IR:');
  });

  it('says a person recorded every line only when that is true', () => {
    const documented = asText(renderSiteReportPdf(report()));
    expect(documented).toContain('Every line in this report was recorded by a person in TechMap.');

    const scanned: ReportAsset = {
      assetTag: 'CAM-07',
      name: 'mac:8c:0d:76:28:8f:b5',
      status: 'in_service',
      category: 'camera',
      specs: {},
      manufacturer: null,
      model: null,
      location: null,
      provenance: 'observed',
      interfaces: [],
    };
    const mixed = asText(
      renderSiteReportPdf(
        report({
          assets: [...report().assets, scanned],
          totals: { ...report().totals, assets: 2, cameras: 1 },
        }),
      ),
    );
    expect(mixed).toContain('a scan found');
    expect(mixed).toContain('CAM-07');
    expect(mixed).not.toContain('Every line in this report was recorded by a person in TechMap.');
  });

  it('is text only: no script, no remote reference, nothing to execute', () => {
    const text = asText(renderSiteReportPdf(report()));
    expect(text).not.toContain('/JavaScript');
    expect(text).not.toContain('/OpenAction');
    expect(text).not.toContain('/URI');
    expect(text).not.toContain('http');
  });

  it('names the file after the site and the day it was generated', () => {
    expect(siteReportPdfFilename(report())).toBe('cairo-hq-main-building-site-report-2026-12-23.pdf');
    expect(siteReportPdfFilename(report({ siteName: '***' }))).toBe('site-site-report-2026-12-23.pdf');
  });
});
