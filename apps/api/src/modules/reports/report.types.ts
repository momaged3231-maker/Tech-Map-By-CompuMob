/**
 * The site documentation report: the shape a client reads.
 *
 * This module is deliberately separate from the API summaries. A report is a
 * document, not a data dump, so it has its own type with only the fields a client
 * should see. `report.builder.ts` decides what survives from the database rows and
 * `report.html.ts` is the only thing that turns it into markup. See
 * Documentation/Review/Phase-2-Domain/ADR_SITE_REPORT.md for what must never appear.
 */

export interface ReportAddress {
  address: string;
  primary: boolean;
}

export interface ReportInterface {
  name: string;
  kind: string;
  macAddress: string | null;
  addresses: ReportAddress[];
}

export interface ReportAsset {
  /** The client's own tag for the device, the only identifier a report may show. */
  assetTag: string;
  name: string;
  status: string;
  /** Camera, recorder, switch and so on: what the device is, in the client's words. */
  category: string;
  /** The per-type fields as recorded. A missing key is "not recorded", not zero. */
  specs: Record<string, string | number>;
  manufacturer: string | null;
  model: string | null;
  /** Where inside the site the device stands, as a person recorded it. Null when nobody has. */
  location: string | null;
  /**
   * Where this asset's facts came from: documented by a person, observed by a scan,
   * or simulated. The closing note of the report is written from these, so a report
   * that contains a scanned asset never claims a person recorded every line.
   */
  provenance: string;
  interfaces: ReportInterface[];
}

/** One channel of a recorder, whether or not a camera is on it. */
export interface ReportChannel {
  nvrTag: string;
  nvrName: string;
  channelNumber: number;
  cameraTag: string | null;
  cameraName: string | null;
}

export interface ReportSegment {
  networkName: string;
  name: string;
  cidr: string;
  gateway: string | null;
  vlan: { number: number; name: string } | null;
  memberCount: number;
}

export interface ReportConnection {
  label: string;
  kind: string;
  /** Human descriptions of each end, in order: "SW-01 Gi0/1" or an asset tag. */
  endpoints: string[];
}

export interface ReportGaps {
  /** Assets with no interface recorded: the report says so rather than implying completeness. */
  undocumentedAssets: string[];
  /** Interfaces with no address recorded. */
  interfacesWithoutAddresses: string[];
  /** Segments nobody is a member of. */
  segmentsWithoutMembers: string[];
  /** Connections with fewer than two ends, so nothing is actually linked. */
  connectionsWithoutTwoEnds: string[];
}

export interface ReportDocument {
  title: string;
  kind: string;
  filename: string;
  /** Which version of it the report is describing. */
  version: number;
  addedAt: string;
}

export interface ReportVisit {
  performedOn: string;
  technician: string;
  summary: string;
  /** The project the visit belonged to, or null for routine work. */
  projectName: string | null;
}

export interface ReportFault {
  openedAt: string;
  closedAt: string | null;
  symptom: string;
  assetTag: string | null;
  assetName: string | null;
  projectName: string | null;
}

/**
 * The work at this site, kept deliberately small: the reader wants to know what
 * happened here and which job it belonged to, not to read a work log. The totals
 * say how many there are, so a capped list never reads as the whole story.
 */
export interface ReportWork {
  visits: ReportVisit[];
  visitsTotal: number;
  faults: ReportFault[];
  faultsTotal: number;
}

export interface SiteReportDocument {
  siteName: string;
  customerName: string;
  generatedAt: string;
  assets: ReportAsset[];
  /** The recorder channel map, grouped by recorder when the report is rendered. */
  channels: ReportChannel[];
  segments: ReportSegment[];
  connections: ReportConnection[];
  /** The current version of each document attached to the site or to its assets. */
  documents: ReportDocument[];
  work: ReportWork;
  gaps: ReportGaps;
  /** Counts for the summary line, derived, so the page cannot contradict itself. */
  totals: {
    assets: number;
    cameras: number;
    channels: number;
    interfaces: number;
    addresses: number;
    segments: number;
    connections: number;
    documents: number;
    gaps: number;
  };
}
