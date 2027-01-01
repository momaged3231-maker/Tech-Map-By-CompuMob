import { buildSiteReport, type SiteReportSource } from './report.builder';
import { escapeHtml, humanize, renderSiteReportHtml } from './report.html';

const source: SiteReportSource = {
  site: { name: 'HQ Cairo', customerName: 'CompuMob' },
  generatedAt: '2026-12-23T19:00:00.000Z',
  assets: [
    {
      assetTag: 'SW-01',
      name: 'Core switch',
      status: 'in_service',
      category: 'switch',
      specs: { port_count: 24 },
      manufacturerName: 'Cisco',
      modelName: 'C9200',
      locationName: 'Rack A',
      provenance: 'documented',
    },
    {
      assetTag: 'AP-02',
      name: 'Lobby access point',
      status: 'in_service',
      category: 'access_point',
      specs: {},
      manufacturerName: null,
      modelName: null,
      locationName: null,
      provenance: 'documented',
    },
    {
      assetTag: 'SRV-03',
      name: 'File server',
      status: 'in_service',
      category: 'other',
      specs: {},
      manufacturerName: null,
      modelName: null,
      locationName: null,
      provenance: 'documented',
    },
  ],
  channels: [],
  interfaces: [
    { assetTag: 'SW-01', name: 'Gi0/1', kind: 'ethernet', macAddress: 'aa:bb:cc:dd:ee:01' },
    { assetTag: 'SW-01', name: 'Gi0/2', kind: 'ethernet', macAddress: null },
  ],
  addresses: [
    { assetTag: 'SW-01', interfaceName: 'Gi0/1', address: '10.0.0.2', primary: true },
    { assetTag: 'SW-01', interfaceName: 'Gi0/1', address: '10.0.0.3', primary: false },
  ],
  segments: [
    { networkName: 'Core LAN', name: 'Management', cidr: '10.0.0.0/24', gateway: '10.0.0.1', vlanNumber: 10, vlanName: 'MGMT', memberCount: 2 },
    { networkName: 'Core LAN', name: 'Voice', cidr: '10.0.9.0/24', gateway: null, vlanNumber: null, vlanName: null, memberCount: 0 },
  ],
  connections: [
    { label: 'Uplink to core', kind: 'ethernet', endpoints: ['SW-01 Gi0/1', 'SW-01 Gi0/2'] },
    { label: 'Spare run', kind: 'ethernet', endpoints: ['SW-01 Gi0/2'] },
  ],
  documents: [
    { title: 'Site plan', kind: 'drawing', filename: 'plan-v2.pdf', version: 2, addedAt: '2026-12-23T10:00:00.000Z' },
    { title: 'Fire certificate', kind: 'certificate', filename: 'fire.pdf', version: 1, addedAt: '2026-12-20T10:00:00.000Z' },
  ],
  work: {
    visits: [
      { performedOn: '2026-12-22', technician: 'tech@compumob.test', summary: 'Replaced the injector.', projectName: 'Cairo HQ refresh' },
      { performedOn: '2026-12-19', technician: null, summary: 'Checked the rack.', projectName: null },
    ],
    visitsTotal: 12,
    faults: [
      {
        openedAt: '2026-12-21T08:00:00.000Z',
        closedAt: '2026-12-22T09:00:00.000Z',
        symptom: 'Lobby camera stopped answering',
        assetTag: 'CAM-01',
        assetName: 'Lobby camera',
        projectName: 'Cairo HQ refresh',
      },
      {
        openedAt: '2026-12-18T08:00:00.000Z',
        closedAt: null,
        symptom: 'Site lost contact',
        assetTag: null,
        assetName: null,
        projectName: null,
      },
    ],
    faultsTotal: 2,
  },
};

describe('buildSiteReport', () => {
  it('computes the four gap lists from the record rather than assuming completeness', () => {
    const report = buildSiteReport(source);
    expect(report.gaps.undocumentedAssets).toEqual(['AP-02', 'SRV-03']);
    expect(report.gaps.interfacesWithoutAddresses).toEqual(['SW-01 Gi0/2']);
    expect(report.gaps.segmentsWithoutMembers).toEqual(['10.0.9.0/24 Voice']);
    expect(report.gaps.connectionsWithoutTwoEnds).toEqual(['Spare run']);
    expect(report.totals.gaps).toBe(5);
  });

  it('counts what it prints, so the summary cannot contradict the tables', () => {
    const report = buildSiteReport(source);
    expect(report.totals).toMatchObject({
      assets: 3,
      interfaces: 2,
      addresses: 2,
      segments: 2,
      connections: 2,
      documents: 2,
    });
  });

  it('lists the site documents by title, with the version a reader should ask for', () => {
    const report = buildSiteReport(source);
    expect(report.documents.map((document) => `${document.title} v${document.version}`)).toEqual([
      'Fire certificate v1',
      'Site plan v2',
    ]);
    const html = renderSiteReportHtml(report);
    expect(html).toContain('Site plan');
    expect(html).toContain('plan-v2.pdf');
  });

  it('dates the report in Cairo time, and names the zone', () => {
    const html = renderSiteReportHtml(buildSiteReport(source));
    // 19:00 UTC in December is 21:00 in Cairo.
    expect(html).toContain('23 Dec 2026, 21:00 (Africa/Cairo)');
  });

  it('shows the work at the site with the project each row belonged to', () => {
    const report = buildSiteReport(source);
    expect(report.work.visits.map((visit) => visit.projectName)).toEqual(['Cairo HQ refresh', null]);
    expect(report.work.faults.map((fault) => fault.projectName)).toEqual(['Cairo HQ refresh', null]);

    const html = renderSiteReportHtml(report);
    expect(html).toContain('Cairo HQ refresh');
    expect(html).toContain('No project');
    // A capped list says how many there are in all, so it never reads as the whole story.
    expect(html).toContain('The last 2 of 12 visits.');
  });

  it('says when a site has no work instead of leaving a silent gap', () => {
    const html = renderSiteReportHtml(
      buildSiteReport({ ...source, work: { visits: [], visitsTotal: 0, faults: [], faultsTotal: 0 } }),
    );
    expect(html).toContain('No visits are recorded for this site.');
    expect(html).toContain('No faults are recorded for this site.');
  });

  it('says when a site has no documents instead of leaving a silent gap', () => {
    const html = renderSiteReportHtml(buildSiteReport({ ...source, documents: [] }));
    expect(html).toContain('No documents are attached to this site.');
  });

  it('orders assets by tag and addresses primary first', () => {
    const report = buildSiteReport(source);
    expect(report.assets.map((asset) => asset.assetTag)).toEqual(['AP-02', 'SRV-03', 'SW-01']);
    const sw = report.assets.find((asset) => asset.assetTag === 'SW-01');
    expect(sw?.interfaces.find((iface) => iface.name === 'Gi0/1')?.addresses.map((a) => a.address)).toEqual([
      '10.0.0.2',
      '10.0.0.3',
    ]);
  });

  it('carries no identifier a client should not see', () => {
    const report = buildSiteReport(source);
    const serialised = JSON.stringify(report);
    expect(serialised).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(serialised).not.toContain('storage');
    expect(serialised).not.toContain('@');
  });
});

describe('renderSiteReportHtml', () => {
  it('escapes everything it prints, including a name with markup in it', () => {
    const report = buildSiteReport({
      ...source,
      assets: [{ ...source.assets[0]!, name: '<script>alert(1)</script>' }],
    });
    const html = renderSiteReportHtml(report);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders the gaps section with the counts, and says "none" when there are none', () => {
    const html = renderSiteReportHtml(buildSiteReport(source));
    expect(html).toContain('What this document does not cover');
    expect(html).toContain('Assets with no interface recorded (2)');
    const clean = renderSiteReportHtml(
      buildSiteReport({ ...source, assets: [source.assets[0]!], interfaces: source.interfaces, segments: [source.segments[0]!], connections: [source.connections[0]!] }),
    );
    expect(clean).toContain('Assets with no interface recorded: none.');
  });

  it('is printable: print styles, no scripts, nothing fetched from the network', () => {
    const html = renderSiteReportHtml(buildSiteReport(source));
    expect(html).toContain('@media print');
    expect(html).toContain('@page');
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toContain('<link');
    expect(html).not.toContain('<img');
  });

  it('prints stored enums as words', () => {
    const html = renderSiteReportHtml(buildSiteReport(source));
    expect(html).toContain('In service');
    expect(html).not.toContain('in_service');
    expect(humanize('out_of_service')).toBe('Out of service');
  });

  it('escapeHtml covers the characters that break an attribute or a cell', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
});
