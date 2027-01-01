import type {
  ReportAsset,
  ReportConnection,
  ReportDocument,
  ReportGaps,
  ReportInterface,
  ReportSegment,
  SiteReportDocument,
} from './report.types';

/**
 * Raw rows, exactly as the repository reads them. The builder is pure: it takes
 * these rows and returns the document, so every rule about what a client sees is
 * testable without a database.
 */
export interface SiteReportSource {
  site: { name: string; customerName: string };
  assets: {
    assetTag: string;
    name: string;
    status: string;
    category: string;
    specs: Record<string, string | number>;
    manufacturerName: string | null;
    modelName: string | null;
    /** The location's name, read from the site's own rooms. Null when nobody recorded one. */
    locationName: string | null;
    /** documented, observed or simulated: where this asset's facts came from. */
    provenance: string;
  }[];
  channels: {
    nvrTag: string;
    nvrName: string;
    channelNumber: number;
    cameraTag: string | null;
    cameraName: string | null;
  }[];
  interfaces: {
    assetTag: string;
    name: string;
    kind: string;
    macAddress: string | null;
  }[];
  addresses: {
    assetTag: string;
    interfaceName: string;
    address: string;
    primary: boolean;
  }[];
  segments: {
    networkName: string;
    name: string;
    cidr: string;
    gateway: string | null;
    vlanNumber: number | null;
    vlanName: string | null;
    memberCount: number;
  }[];
  connections: {
    label: string;
    kind: string;
    /** Each end as the client should read it: interface name with its asset tag. */
    endpoints: string[];
  }[];
  documents: {
    title: string;
    kind: string;
    filename: string;
    version: number;
    addedAt: string;
  }[];
  /** The last few visits and faults, and how many there are in all. */
  work: {
    visits: {
      performedOn: string;
      technician: string | null;
      summary: string;
      projectName: string | null;
    }[];
    visitsTotal: number;
    faults: {
      openedAt: string;
      closedAt: string | null;
      symptom: string;
      assetTag: string | null;
      assetName: string | null;
      projectName: string | null;
    }[];
    faultsTotal: number;
  };
  generatedAt: string;
}

/**
 * Builds the report document. Ordering is stable and human: assets by tag,
 * interfaces by name, addresses primary first, segments by CIDR, connections by
 * label. A report that reorders between two runs is a report nobody trusts.
 */
export function buildSiteReport(source: SiteReportSource): SiteReportDocument {
  const addressesByInterface = new Map<string, { address: string; primary: boolean }[]>();
  for (const address of source.addresses) {
    const key = interfaceKey(address.assetTag, address.interfaceName);
    const list = addressesByInterface.get(key) ?? [];
    list.push({ address: address.address, primary: address.primary });
    addressesByInterface.set(key, list);
  }
  for (const list of addressesByInterface.values()) {
    list.sort((a, b) => (a.primary === b.primary ? a.address.localeCompare(b.address) : a.primary ? -1 : 1));
  }

  const interfacesByAsset = new Map<string, ReportInterface[]>();
  for (const iface of source.interfaces) {
    const list = interfacesByAsset.get(iface.assetTag) ?? [];
    list.push({
      name: iface.name,
      kind: iface.kind,
      macAddress: iface.macAddress,
      addresses: addressesByInterface.get(interfaceKey(iface.assetTag, iface.name)) ?? [],
    });
    interfacesByAsset.set(iface.assetTag, list);
  }

  const assets: ReportAsset[] = source.assets
    .map((asset) => ({
      assetTag: asset.assetTag,
      name: asset.name,
      status: asset.status,
      category: asset.category,
      specs: asset.specs,
      manufacturer: asset.manufacturerName,
      model: asset.modelName,
      location: asset.locationName,
      provenance: asset.provenance,
      interfaces: (interfacesByAsset.get(asset.assetTag) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag));

  const segments: ReportSegment[] = source.segments
    .map((segment) => ({
      networkName: segment.networkName,
      name: segment.name,
      cidr: segment.cidr,
      gateway: segment.gateway,
      vlan:
        segment.vlanNumber === null
          ? null
          : { number: segment.vlanNumber, name: segment.vlanName ?? '' },
      memberCount: segment.memberCount,
    }))
    .sort((a, b) => a.cidr.localeCompare(b.cidr, undefined, { numeric: true }));

  const connections: ReportConnection[] = source.connections
    .map((connection) => ({
      label: connection.label,
      kind: connection.kind,
      endpoints: connection.endpoints,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const documents: ReportDocument[] = source.documents
    .map((document) => ({
      title: document.title,
      kind: document.kind,
      filename: document.filename,
      version: document.version,
      addedAt: document.addedAt,
    }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.version - b.version);

  const gaps: ReportGaps = {
    undocumentedAssets: assets.filter((asset) => asset.interfaces.length === 0).map((asset) => asset.assetTag),
    interfacesWithoutAddresses: assets.flatMap((asset) =>
      asset.interfaces
        .filter((iface) => iface.addresses.length === 0)
        .map((iface) => `${asset.assetTag} ${iface.name}`),
    ),
    segmentsWithoutMembers: segments
      .filter((segment) => segment.memberCount === 0)
      .map((segment) => `${segment.cidr} ${segment.name}`.trim()),
    connectionsWithoutTwoEnds: connections
      .filter((connection) => connection.endpoints.length < 2)
      .map((connection) => connection.label),
  };

  // The channel map, sorted so two runs of the same site produce the same page.
  const channels = source.channels
    .map((channel) => ({
      nvrTag: channel.nvrTag,
      nvrName: channel.nvrName,
      channelNumber: channel.channelNumber,
      cameraTag: channel.cameraTag,
      cameraName: channel.cameraName,
    }))
    .sort((a, b) => a.nvrTag.localeCompare(b.nvrTag) || a.channelNumber - b.channelNumber);

  const work = {
    visits: source.work.visits.map((visit) => ({
      performedOn: visit.performedOn,
      technician: visit.technician ?? 'unknown',
      summary: visit.summary,
      projectName: visit.projectName,
    })),
    visitsTotal: source.work.visitsTotal,
    faults: source.work.faults.map((fault) => ({
      openedAt: fault.openedAt,
      closedAt: fault.closedAt,
      symptom: fault.symptom,
      assetTag: fault.assetTag,
      assetName: fault.assetName,
      projectName: fault.projectName,
    })),
    faultsTotal: source.work.faultsTotal,
  };

  const totals = {
    assets: assets.length,
    cameras: assets.filter((asset) => asset.category === 'camera').length,
    channels: channels.length,
    interfaces: assets.reduce((sum, asset) => sum + asset.interfaces.length, 0),
    addresses: assets.reduce(
      (sum, asset) => sum + asset.interfaces.reduce((inner, iface) => inner + iface.addresses.length, 0),
      0,
    ),
    segments: segments.length,
    connections: connections.length,
    documents: documents.length,
    gaps:
      gaps.undocumentedAssets.length +
      gaps.interfacesWithoutAddresses.length +
      gaps.segmentsWithoutMembers.length +
      gaps.connectionsWithoutTwoEnds.length,
  };

  return {
    siteName: source.site.name,
    customerName: source.site.customerName,
    generatedAt: source.generatedAt,
    documents,
    work,
    assets,
    channels,
    segments,
    connections,
    gaps,
    totals,
  };
}

function interfaceKey(assetTag: string, interfaceName: string): string {
  return `${assetTag}\u0000${interfaceName}`;
}
