import { activeSpecFields } from '@techmap/contracts';
import type { ReportAsset, SiteReportDocument } from './report.types';
import { formatReportTime } from './report.clock';
import { countOf } from './report.words';
import { INK, MUTED, ReportLayout, type Column } from './report.layout';

/**
 * The site report as a PDF, the document an installer hands a client.
 *
 * It is laid out as tables rather than as a wall of text, because that is what a
 * client reads: a row per device, a column per fact. Every table repeats its header on
 * each page it continues onto, a row is never split across a page, and the footer
 * carries "page n of m", so a forty-camera site paginates instead of shrinking.
 *
 * Nothing here invents a fact. A field nobody recorded reads "Not recorded"; a section
 * with nothing in it says so in a sentence.
 */

const NOT_RECORDED = 'Not recorded';

const CATEGORY_TITLES: Record<string, string> = {
  camera: 'Cameras',
  nvr: 'Recorders',
  switch: 'Switches',
  router: 'Routers',
  access_point: 'Access points',
  firewall: 'Firewalls',
  other: 'Other equipment',
};

const CATEGORY_ORDER = ['camera', 'nvr', 'switch', 'router', 'access_point', 'firewall', 'other'];

function humanize(value: string): string {
  const spaced = value.replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** A recorded field, or the words that say it is missing. */
function spec(asset: ReportAsset, key: string, unit?: string): string {
  const value = asset.specs[key];
  if (value === undefined || value === null || value === '') return NOT_RECORDED;
  return unit ? `${value} ${unit}` : String(value);
}

function seatOf(report: SiteReportDocument, assetTag: string): string {
  const seat = report.channels.find((channel) => channel.cameraTag === assetTag);
  return seat ? `${seat.nvrTag} ch ${seat.channelNumber}` : NOT_RECORDED;
}

function columnsFor(category: string): { headers: string[]; widths: number[]; row: (asset: ReportAsset, report: SiteReportDocument) => string[] } {
  switch (category) {
    case 'camera': {
      // Cameras are printed as blocks further down, because a camera carries more facts
      // than a page has room for as columns. This shape is the fallback, and it follows
      // the same field list the product asks for, so a retired field cannot reappear in
      // a client's document by being hardcoded here.
      const fields = activeSpecFields('camera');
      const fixed = 52 + 109 + 46;
      const width = Math.floor((499 - fixed) / Math.max(fields.length, 1));
      return {
        headers: ['Tag', 'Name', ...fields.map((field) => field.label), 'Recorder'],
        widths: [52, 109, ...fields.map(() => width), 46],
        row: (asset, report) => [
          asset.assetTag,
          asset.name,
          ...fields.map((field) => spec(asset, field.key, field.unit)),
          seatOf(report, asset.assetTag),
        ],
      };
    }
    case 'nvr':
      return {
        headers: ['Tag', 'Name', 'Channels', 'Storage', 'Cameras on it', 'Status'],
        widths: [70, 163, 60, 70, 90, 46],
        row: (asset, report) => [
          asset.assetTag,
          asset.name,
          spec(asset, 'channel_count'),
          spec(asset, 'storage_capacity_tb', 'TB'),
          String(report.channels.filter((channel) => channel.nvrTag === asset.assetTag && channel.cameraTag).length),
          humanize(asset.status),
        ],
      };
    case 'switch':
      return {
        headers: ['Tag', 'Name', 'Ports', 'PoE budget', 'Serial', 'Status'],
        widths: [70, 163, 55, 75, 90, 46],
        row: (asset) => [
          asset.assetTag,
          asset.name,
          spec(asset, 'port_count'),
          spec(asset, 'poe_budget_w', 'W'),
          asset.interfaces.length === 0 ? NOT_RECORDED : String(asset.interfaces.length),
          humanize(asset.status),
        ],
      };
    case 'router':
      return {
        headers: ['Tag', 'Name', 'WAN ports', 'LAN ports', 'Firmware', 'Status'],
        widths: [70, 153, 65, 65, 100, 46],
        row: (asset) => [
          asset.assetTag,
          asset.name,
          spec(asset, 'wan_port_count'),
          spec(asset, 'lan_port_count'),
          spec(asset, 'firmware_version'),
          humanize(asset.status),
        ],
      };
    case 'access_point':
      return {
        headers: ['Tag', 'Name', 'Wi-Fi', 'Bands', 'Clients', 'PoE', 'Firmware'],
        widths: [64, 130, 58, 74, 50, 40, 83],
        row: (asset) => [
          asset.assetTag,
          asset.name,
          spec(asset, 'wifi_standard'),
          spec(asset, 'bands'),
          spec(asset, 'max_clients'),
          spec(asset, 'poe_powered'),
          spec(asset, 'firmware_version'),
        ],
      };
    case 'firewall':
      return {
        headers: ['Tag', 'Name', 'Throughput', 'Sessions', 'Licence expiry', 'Firmware'],
        widths: [64, 130, 74, 60, 92, 79],
        row: (asset) => [
          asset.assetTag,
          asset.name,
          spec(asset, 'throughput_mbps', 'Mbps'),
          spec(asset, 'concurrent_sessions'),
          spec(asset, 'licence_expiry'),
          spec(asset, 'firmware_version'),
        ],
      };
    default:
      return {
        headers: ['Tag', 'Name', 'Make and model', 'Addresses', 'Status'],
        widths: [70, 153, 110, 120, 46],
        row: (asset) => [
          asset.assetTag,
          asset.name,
          [asset.manufacturer, asset.model].filter(Boolean).join(' ') || NOT_RECORDED,
          asset.interfaces.flatMap((iface) => iface.addresses.map((address) => address.address)).join(', ') ||
            NOT_RECORDED,
          humanize(asset.status),
        ],
      };
  }
}


/**
 * What this document is made of, said honestly.
 *
 * The sentence is written from the assets actually in the report, so a report that
 * carries a device a scan found never tells the client a person recorded every line.
 * A planned asset is called out because it has not been installed.
 */
function provenanceNote(report: SiteReportDocument): string {
  const observed = report.assets.filter((asset) => asset.provenance === 'observed');
  const simulated = report.assets.filter((asset) => asset.provenance === 'simulated');
  const planned = report.assets.filter((asset) => asset.status === 'planned');

  const parts: string[] = [];
  const exceptions: string[] = [];
  if (observed.length > 0) {
    exceptions.push(
      `the ${countOf(observed.length, 'asset')} a scan found (${observed.map((asset) => asset.assetTag).join(', ')})`,
    );
  }
  if (simulated.length > 0) {
    exceptions.push(
      `the ${countOf(simulated.length, 'simulated asset')} (${simulated.map((asset) => asset.assetTag).join(', ')})`,
    );
  }

  if (report.assets.length === 0) {
    parts.push('This report has no assets to describe yet.');
  } else if (exceptions.length === 0) {
    parts.push('Every line in this report was recorded by a person in TechMap.');
  } else {
    parts.push(`Every line in this report was recorded by a person in TechMap, except ${exceptions.join(' and ')}.`);
    if (observed.length > 0) {
      parts.push(
        'For an asset a scan found, the device answered the scan and a person accepted it: the address and the times come from the scan, and every other field stays "Not recorded" until someone records it.',
      );
    }
  }
  parts.push('Nothing here is a live reading from a device.');
  if (planned.length > 0) {
    parts.push(`${countOf(planned.length, 'asset marked planned has', 'assets marked planned have')} not been installed.`);
  }
  return parts.join(' ');
}

export function renderSiteReportPdf(report: SiteReportDocument): Buffer {
  const layout = new ReportLayout(
    'TechMap by Compu Mob',
    `${report.siteName} - site report`,
    `Generated from TechMap records on ${formatReportTime(report.generatedAt)}. Documented facts only; nothing here is live status.`,
  );

  const { totals } = report;

  layout.space(4);
  layout.paragraph('SITE REPORT', 9, MUTED);
  layout.space(2);
  layout.heading(report.siteName);
  layout.fact('Customer', report.customerName);
  layout.fact('Report date', formatReportTime(report.generatedAt));
  layout.fact(
    'Recorded',
    [
      countOf(totals.assets, 'asset'),
      countOf(totals.cameras, 'camera'),
      `${totals.channels} recorder ${totals.channels === 1 ? 'channel' : 'channels'}`,
      countOf(totals.documents, 'document'),
    ].join(', '),
  );
  layout.space(6);

  layout.heading('Assets');
  if (report.assets.length === 0) {
    layout.paragraph('No assets are recorded for this site yet.', 9, MUTED);
  } else {
    layout.paragraph(
      'Grouped by type. A field that was never recorded reads "Not recorded" rather than being left blank.',
      9,
      MUTED,
    );
    for (const category of CATEGORY_ORDER) {
      const assets = report.assets.filter((asset) => asset.category === category);
      if (assets.length === 0) continue;
      layout.subheading(CATEGORY_TITLES[category] ?? humanize(category));
      if (category === 'camera') {
        // A camera carries more facts than a page has room for as columns, and a fact
        // cut to "Not reco..." is worse than no column at all. So each camera is a
        // block: who it is on one line, what was recorded underneath, wrapped. The
        // fields are the ones the product still asks for, in the same order as the form.
        const fields = activeSpecFields('camera');
        for (const asset of assets) {
          const seat = seatOf(report, asset.assetTag);
          const where = seat === NOT_RECORDED ? 'Not on a recorder channel' : `On ${seat}`;
          layout.entry(
            `${asset.assetTag}  ${asset.name}  -  ${where}`,
            fields.map((field) => `${field.label}: ${spec(asset, field.key, field.unit)}`).join(' | '),
          );
        }
        continue;
      }
      const shape = columnsFor(category);
      const columns: Column[] = shape.headers.map((header, index) => ({ header, width: shape.widths[index] ?? 70 }));
      layout.table(columns, assets.map((asset) => shape.row(asset, report)));
    }
    const unknown = report.assets.filter((asset) => !CATEGORY_ORDER.includes(asset.category));
    if (unknown.length > 0) {
      layout.subheading('Other equipment');
      layout.table(
        [
          { header: 'Tag', width: 70 },
          { header: 'Name', width: 200 },
          { header: 'Status', width: 80 },
        ],
        unknown.map((asset) => [asset.assetTag, asset.name, humanize(asset.status)]),
      );
    }
  }

  layout.heading('Cameras against recorder channels');
  if (report.channels.length === 0) {
    layout.paragraph('No recorder channels are recorded for this site yet.', 9, MUTED);
  } else {
    const byRecorder = new Map<string, SiteReportDocument['channels']>();
    for (const channel of report.channels) {
      const list = byRecorder.get(channel.nvrTag) ?? [];
      list.push(channel);
      byRecorder.set(channel.nvrTag, list);
    }
    for (const [nvrTag, channels] of byRecorder) {
      const nvrName = channels[0]?.nvrName ?? nvrTag;
      layout.subheading(`${nvrName} (${nvrTag})`);
      layout.table(
        [
          { header: 'Channel', width: 70 },
          { header: 'Camera tag', width: 90 },
          { header: 'Camera', width: 220 },
          { header: 'State', width: 119 },
        ],
        channels.map((channel) => [
          String(channel.channelNumber),
          channel.cameraTag ?? '-',
          channel.cameraName ?? '-',
          channel.cameraTag ? 'Assigned' : 'Unassigned',
        ]),
      );
    }
  }

  layout.heading('Networks');
  if (report.segments.length === 0) {
    layout.paragraph('No networks are recorded for this site yet.', 9, MUTED);
  } else {
    const byNetwork = new Map<string, SiteReportDocument['segments']>();
    for (const segment of report.segments) {
      const list = byNetwork.get(segment.networkName) ?? [];
      list.push(segment);
      byNetwork.set(segment.networkName, list);
    }
    for (const [networkName, segments] of byNetwork) {
      layout.subheading(networkName);
      layout.table(
        [
          { header: 'Segment', width: 130 },
          { header: 'Address range', width: 110 },
          { header: 'Gateway', width: 100 },
          { header: 'VLAN', width: 60 },
          { header: 'Members', width: 99 },
        ],
        segments.map((segment) => [
          segment.name,
          segment.cidr,
          segment.gateway ?? NOT_RECORDED,
          segment.vlan ? String(segment.vlan.number) : NOT_RECORDED,
          String(segment.memberCount),
        ]),
      );
    }
  }

  layout.heading('Connections');
  layout.table(
    [
      { header: 'Connection', width: 150 },
      { header: 'Kind', width: 80 },
      { header: 'Ends', width: 269 },
    ],
    report.connections.map((connection) => [
      connection.label,
      humanize(connection.kind),
      connection.endpoints.length > 0 ? connection.endpoints.join(' to ') : NOT_RECORDED,
    ]),
    'No connections are recorded for this site yet.',
  );

  layout.heading('Documents');
  layout.table(
    [
      { header: 'Title', width: 220 },
      { header: 'Kind', width: 80 },
      { header: 'Version', width: 60 },
      { header: 'Added', width: 139 },
    ],
    report.documents.map((document) => [
      document.title,
      humanize(document.kind),
      `v${document.version}`,
      document.addedAt.slice(0, 10),
    ]),
    'No documents are filed against this site yet.',
  );

  layout.heading('Work');
  layout.subheading('Visits');
  layout.table(
    [
      { header: 'Day', width: 70 },
      { header: 'Who', width: 140 },
      { header: 'Project', width: 100 },
      { header: 'What was done', width: 189 },
    ],
    report.work.visits.map((visit) => [
      visit.performedOn,
      visit.technician,
      visit.projectName ?? 'No project',
      visit.summary,
    ]),
    'No visits are recorded for this site yet.',
  );
  if (report.work.visitsTotal > report.work.visits.length) {
    layout.paragraph(`The last ${report.work.visits.length} of ${report.work.visitsTotal} visits.`, 8, MUTED);
  }

  layout.subheading('Faults');
  layout.table(
    [
      { header: 'Opened', width: 70 },
      { header: 'Symptom', width: 180 },
      { header: 'Device', width: 90 },
      { header: 'Project', width: 90 },
      { header: 'State', width: 69 },
    ],
    report.work.faults.map((fault) => [
      fault.openedAt.slice(0, 10),
      fault.symptom,
      fault.assetTag ? `${fault.assetTag}${fault.assetName ? ` ${fault.assetName}` : ''}` : 'The whole site',
      fault.projectName ?? 'No project',
      fault.closedAt ? `Closed ${fault.closedAt.slice(0, 10)}` : 'Open',
    ]),
    'No faults are recorded for this site yet.',
  );
  if (report.work.faultsTotal > report.work.faults.length) {
    layout.paragraph(`The last ${report.work.faults.length} of ${report.work.faultsTotal} faults.`, 8, MUTED);
  }

  layout.heading('What is still missing');
  const { gaps } = report;
  const lines = [
    ...gaps.undocumentedAssets.map((tag) => `Asset with no interface recorded: ${tag}`),
    ...gaps.interfacesWithoutAddresses.map((name) => `Interface with no address recorded: ${name}`),
    ...gaps.segmentsWithoutMembers.map((name) => `Segment with nobody in it: ${name}`),
    ...gaps.connectionsWithoutTwoEnds.map((label) => `Connection with fewer than two ends: ${label}`),
  ];
  if (lines.length === 0) {
    layout.paragraph('Nothing in what this report covers is missing.', 9, MUTED);
  } else {
    for (const line of lines) layout.paragraph(`- ${line}`, 9, INK);
  }

  layout.space(8);
  layout.paragraph(provenanceNote(report), 8, MUTED);

  return layout.toBuffer();
}

/** A filename a client can receive without it looking like a machine wrote it. */
export function siteReportPdfFilename(report: SiteReportDocument): string {
  const slug = report.siteName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug === '' ? 'site' : slug}-site-report-${report.generatedAt.slice(0, 10)}.pdf`;
}
