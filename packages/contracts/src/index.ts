/**
 * @techmap/contracts — shared API contract primitives ONLY.
 * No business logic, no secrets, no authorization decisions.
 * Enforcement lives exclusively in apps/api.
 */

export const API_BASE_PATH = '/api/v1' as const;

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: { requestId: string };
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown[];
    requestId: string;
  };
}

export interface HealthData {
  status: 'ok';
  service: 'techmap-api';
  timestamp: string;
}

export type HealthResponse = ApiSuccessEnvelope<HealthData>;


export type HealthCheckStatus = 'up' | 'down';

export interface HealthCheckResult {
  status: HealthCheckStatus;
  detail?: string;
}

/**
 * Readiness payload. `checks` is keyed by dependency name (for example
 * 'postgres'). An empty object means no dependency checks are registered yet,
 * which is stated explicitly rather than implying the service is dependency-free.
 */
export interface ReadinessData {
  status: 'ok' | 'degraded';
  service: 'techmap-api';
  timestamp: string;
  uptimeSeconds: number;
  checks: Record<string, HealthCheckResult>;
}

export type ReadinessResponse = ApiSuccessEnvelope<ReadinessData>;

/** A company the caller created for themselves, and the role they hold in it. */
export interface TenantSummary {
  id: string;
  name: string;
  /** The unique address the row is stored under; derived from the name, never shown. */
  slug: string;
  role: string;
}

export interface MembershipSummary {
  tenantId: string;
  role: string;
  status: string;
}

/**
 * The password policy the product enforces. Raising it re-asks every account,
 * because the version each person satisfied is recorded on their row.
 */
export const PASSWORD_POLICY_VERSION = 1;

/** What the rule checks, and what it does not, in words a person can repeat. */
export const PASSWORD_RULE_SUMMARY =
  'At least 12 characters, not a common password, not your email address and not a simple sequence. ' +
  'It is not checked against known breached passwords.';

export interface MeData {
  userId: string;
  email?: string;
  /** What the person calls themselves; null until they set it. */
  displayName: string | null;
  aal: 'aal1' | 'aal2';
  mfaRequired: boolean;
  /** Whether this person has set a password the app checked. */
  passwordPolicy: { current: boolean; version: number };
  /** The person's own second factor, off unless they turned it on (ADR-0035). */
  secondFactor?: { enabled: boolean };
  memberships: MembershipSummary[];
}

export type MeResponse = ApiSuccessEnvelope<MeData>;

export interface CustomerSummary {
  id: string;
  name: string;
  createdAt: string;
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
  /** The client's mobile number, as typed. Null when nobody recorded one. */
  mobile: string | null;
  /** An address or a Google Maps link, exactly as the person pasted it. */
  locationText: string | null;
  /** Lifted from a pasted Maps link when it carried coordinates; null otherwise. */
  latitude: number | null;
  longitude: number | null;
}

export interface SiteSummary {
  id: string;
  customerId: string;
  name: string;
  createdAt: string;
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
}

export interface ProjectSummary {
  id: string;
  customerId: string;
  name: string;
  createdAt: string;
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
}

/**
 * D-05: the supported location kinds. A location is a place inside a site, and
 * the kind is descriptive only; the tree is what carries the meaning.
 */
export interface ProjectLinkResult {
  projectId: string;
  siteId: string;
  linked: boolean;
}

export type LocationKind = 'building' | 'floor' | 'room' | 'rack' | 'area' | 'other';

export const LOCATION_KINDS: readonly LocationKind[] = ['building', 'floor', 'room', 'rack', 'area', 'other'];

export interface LocationSummary {
  id: string;
  siteId: string;
  parentId: string | null;
  kind: LocationKind;
  name: string;
  createdAt: string;
}

export type AssetStatus = 'planned' | 'active' | 'maintenance' | 'retired';

export const ASSET_STATUSES: readonly AssetStatus[] = ['planned', 'active', 'maintenance', 'retired'];

/**
 * ADR-0006. Documented is what a person recorded, observed is what a collector
 * saw, simulated is what a model produced. They are separate values so no screen
 * or query can quietly treat one as another.
 */
export type Provenance = 'documented' | 'observed' | 'simulated';

export const PROVENANCES: readonly Provenance[] = ['documented', 'observed', 'simulated'];

export interface ManufacturerSummary {
  id: string;
  name: string;
  createdAt: string;
}

export interface DeviceModelSummary {
  id: string;
  manufacturerId: string;
  name: string;
  createdAt: string;
}

/**
 * What a device is, in the words a CCTV estate uses. `other` is the default, so every
 * asset recorded before this existed keeps working and a screen can say "not
 * recorded" rather than guess.
 */
export type AssetCategory = 'camera' | 'nvr' | 'switch' | 'router' | 'access_point' | 'firewall' | 'other';

export const ASSET_CATEGORIES: readonly AssetCategory[] = [
  'camera',
  'nvr',
  'switch',
  'router',
  'access_point',
  'firewall',
  'other',
];

export interface AssetSpecField {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'enum' | 'date';
  unit?: string;
  options?: readonly string[];
  /**
   * No longer asked for. A retired field keeps its definition so an asset that already
   * recorded it still validates and still reads, but no screen offers it and no report
   * prints it. Retiring is the only way to stop asking for a field without emptying the
   * column: the specs object takes any key, so dropping the definition would make every
   * existing value unreadable and every save that still carried one a 422.
   */
  retired?: boolean;
}

/**
 * The fields each category carries, in the order the screen shows them. Shared by the
 * API's validation and the web form, so neither can offer a field the other refuses.
 * Adding one is a change here and a deploy: the specs column takes any object.
 */
export const ASSET_SPEC_FIELDS: Record<AssetCategory, readonly AssetSpecField[]> = {
  camera: [
    { key: 'resolution', label: 'Resolution', kind: 'text' },
    // Retired 2026-12-29: the owner records neither, and asking for them made every
    // camera read "Not recorded" twice. Values already stored stay stored.
    { key: 'lens', label: 'Lens', kind: 'text', retired: true },
    { key: 'night_ir_range_m', label: 'Night / IR range', kind: 'number', unit: 'm', retired: true },
    { key: 'ip_rating', label: 'IP rating', kind: 'enum', options: ['IP66', 'IP67', 'IP68', 'indoor', 'other'] },
    { key: 'firmware_version', label: 'Firmware version', kind: 'text' },
  ],
  nvr: [
    { key: 'channel_count', label: 'Channels', kind: 'number' },
    { key: 'storage_capacity_tb', label: 'Storage capacity', kind: 'number', unit: 'TB' },
  ],
  switch: [
    { key: 'port_count', label: 'Ports', kind: 'number' },
    { key: 'poe_budget_w', label: 'PoE budget', kind: 'number', unit: 'W' },
  ],
  router: [
    { key: 'wan_port_count', label: 'WAN ports', kind: 'number' },
    { key: 'lan_port_count', label: 'LAN ports', kind: 'number' },
    { key: 'firmware_version', label: 'Firmware version', kind: 'text' },
  ],
  access_point: [
    { key: 'wifi_standard', label: 'Wi-Fi standard', kind: 'enum', options: ['Wi-Fi 5', 'Wi-Fi 6', 'Wi-Fi 6E', 'Wi-Fi 7'] },
    { key: 'bands', label: 'Bands', kind: 'text' },
    { key: 'max_clients', label: 'Max clients', kind: 'number' },
    { key: 'poe_powered', label: 'PoE powered', kind: 'enum', options: ['yes', 'no'] },
    { key: 'firmware_version', label: 'Firmware version', kind: 'text' },
  ],
  firewall: [
    { key: 'throughput_mbps', label: 'Throughput', kind: 'number', unit: 'Mbps' },
    { key: 'concurrent_sessions', label: 'Concurrent sessions', kind: 'number' },
    { key: 'licence_expiry', label: 'Licence expiry', kind: 'date' },
    { key: 'firmware_version', label: 'Firmware version', kind: 'text' },
  ],
  other: [],
};

/**
 * The fields a screen offers today, in the order it shows them. Retired fields are left
 * out of the form and out of the documents, so the list a person sees is the list the
 * product still asks for.
 */
export function activeSpecFields(category: AssetCategory): readonly AssetSpecField[] {
  return (ASSET_SPEC_FIELDS[category] ?? []).filter((field) => !field.retired);
}

/**
 * The fields kept only so an asset that recorded them still reads. They are never
 * offered, and a save has to carry them through rather than drop them.
 */
export function retiredSpecFields(category: AssetCategory): readonly AssetSpecField[] {
  return (ASSET_SPEC_FIELDS[category] ?? []).filter((field) => field.retired === true);
}

/** A recorded field value. Numbers stay numbers so sorting and units are honest. */
export type AssetSpecs = Record<string, string | number>;

/** The most channels one NVR may carry, so a typo cannot ask for a million rows. */
export const NVR_MAX_CHANNELS = 256;

/**
 * What the connector has actually observed of a device, as opposed to what the record says about it.
 *
 * `online` means the device appeared in the most recent finished discovery run for its site;
 * `offline` means the connector has seen it before but not in that run; `never` means no run has
 * ever reported it, so there is no state to show and the screen says so instead of guessing.
 */
export type ConnectorPresence = 'online' | 'offline' | 'never';

export interface AssetScanState {
  presence: ConnectorPresence;
  /** When the connector last saw the device, or null when it never has. */
  lastSeenAt: string | null;
}

export interface AssetSummary {
  id: string;
  siteId: string;
  /** Kept on the asset and its own page. The lists show the address and the scan state instead. */
  assetTag: string;
  name: string;
  status: AssetStatus;
  provenance: Provenance;
  /** The primary address on the asset's interfaces, else the address the connector last saw. */
  ipAddress: string | null;
  scan: AssetScanState;
  manufacturerId: string | null;
  modelId: string | null;
  /** The model as it was typed, when the list had no row for it. Null when modelId is set. */
  modelText: string | null;
  /** The name of the model row the asset points at, read beside it. Null when none is chosen. */
  modelName: string | null;
  /** The place inside the site where the device stands. Null when nobody recorded one. */
  locationId: string | null;
  /** The location's name, read beside the asset. Null when no location is set. */
  locationName: string | null;
  serialNumber: string | null;
  notes: string | null;
  category: AssetCategory;
  specs: AssetSpecs;
  createdAt: string;
}

/**
 * One channel of an NVR. The channel exists whether or not a camera is on it: an
 * empty channel is a fact the screen shows, not a missing row.
 */
export interface NvrChannelSummary {
  id: string;
  nvrAssetId: string;
  channelNumber: number;
  cameraAssetId: string | null;
  cameraAssetTag: string | null;
  cameraName: string | null;
}

export type InterfaceKind = 'ethernet' | 'wifi' | 'virtual' | 'other';

export const INTERFACE_KINDS: readonly InterfaceKind[] = ['ethernet', 'wifi', 'virtual', 'other'];

export interface InterfaceSummary {
  id: string;
  assetId: string;
  name: string;
  macAddress: string | null;
  kind: InterfaceKind;
  provenance: Provenance;
  createdAt: string;
}

export interface AddressSummary {
  id: string;
  interfaceId: string;
  address: string;
  family: 4 | 6;
  isPrimary: boolean;
  provenance: Provenance;
  createdAt: string;
}

export type DocumentKind = 'drawing' | 'photo' | 'manual' | 'certificate' | 'report' | 'other';

export const DOCUMENT_KINDS: readonly DocumentKind[] = ['drawing', 'photo', 'manual', 'certificate', 'report', 'other'];

/** Upload policy. The API enforces it, and the bucket in the storage migration mirrors it. */
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

/**
 * The source of truth for what may be uploaded. The office formats are here because
 * a site handover usually arrives as a DOCX delivery note or an XLSX cable schedule,
 * not as a photograph. The storage bucket in
 * migrations 20261223180000 and 20261225190000 must list exactly these types; adding one here without
 * adding it there means the API accepts a file the bucket then refuses.
 */
export const DOCUMENT_ALLOWED_MIME_TYPES: readonly string[] = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

export interface DocumentSummary {
  id: string;
  title: string;
  kind: DocumentKind;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  provenance: Provenance;
  createdAt: string;
  /** 1 for the first upload, and one more for each replacement. */
  version: number;
  /** The version this one replaced, or null for the first. */
  supersedesId: string | null;
  /** True when no later version replaced this one: the row a reader should use. */
  isCurrent: boolean;
  /** Set when the document was deleted; it stays readable in the audit trail only. */
  deletedAt: string | null;
}

export interface DocumentLinkSummary {
  id: string;
  documentId: string;
  assetId: string | null;
  siteId: string | null;
  createdAt: string;
}

/** A short-lived, server-mediated download. The bucket itself stays private. */
export interface DocumentDownload {
  url: string;
  expiresAt: string;
}

export type DiagramShape = 'device' | 'area' | 'text' | 'note';

export const DIAGRAM_SHAPES: readonly DiagramShape[] = ['device', 'area', 'text', 'note'];

export type EdgeKind = 'physical' | 'logical' | 'annotation';

export const EDGE_KINDS: readonly EdgeKind[] = ['physical', 'logical', 'annotation'];

export interface DiagramSummary {
  id: string;
  siteId: string;
  name: string;
  description: string | null;
  createdAt: string;
}

export interface DiagramNodeSummary {
  id: string;
  diagramId: string;
  assetId: string | null;
  label: string;
  shape: DiagramShape;
  pageNumber: number;
  x: number;
  y: number;
}

export interface DiagramEdgeSummary {
  id: string;
  diagramId: string;
  fromNodeId: string;
  toNodeId: string;
  label: string | null;
  kind: EdgeKind;
  pageNumber: number;
}

export type NetworkKind = 'lan' | 'wan' | 'dmz' | 'vpn' | 'management' | 'other';

export const NETWORK_KINDS: readonly NetworkKind[] = ['lan', 'wan', 'dmz', 'vpn', 'management', 'other'];

export interface VlanSummary {
  id: string;
  siteId: string;
  vlanNumber: number;
  name: string;
  description: string | null;
  provenance: Provenance;
}

export interface NetworkSummary {
  id: string;
  siteId: string | null;
  name: string;
  kind: NetworkKind;
  description: string | null;
  provenance: Provenance;
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
}

export interface SegmentSummary {
  id: string;
  networkId: string;
  cidr: string;
  name: string;
  gateway: string | null;
  vlanId: string | null;
  /** The VLAN's number and name, so a screen can show what a person named. */
  vlanNumber: number | null;
  vlanName: string | null;
  provenance: Provenance;
}

export interface SegmentMemberSummary {
  id: string;
  segmentId: string;
  interfaceId: string | null;
  assetId: string | null;
  provenance: Provenance;
}

export type ConnectionKind = 'physical' | 'logical';

export const CONNECTION_KINDS: readonly ConnectionKind[] = ['physical', 'logical'];

/** One end of a connection: an interface or a whole asset, at a position. */
export interface ConnectionEndpointInput {
  interfaceId?: string | null;
  assetId?: string | null;
}

export interface ConnectionEndpointSummary {
  id: string;
  connectionId: string;
  position: number;
  interfaceId: string | null;
  assetId: string | null;
  /**
   * The names behind those ids, resolved by the server so a list can print "SW-01 Gi1/0/12"
   * instead of "interface 1a2b3c4d". Null when the row points at something deleted.
   */
  assetTag?: string | null;
  assetName?: string | null;
  interfaceName?: string | null;
}

export interface ConnectionSummary {
  id: string;
  kind: ConnectionKind;
  label: string | null;
  provenance: Provenance;
  endpoints: ConnectionEndpointSummary[];
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
}

export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'removed';

export const MEMBERSHIP_STATUSES: readonly MembershipStatus[] = ['invited', 'active', 'suspended', 'removed'];

export const ASSIGNABLE_ROLES: readonly string[] = [
  'tenant_owner',
  'tenant_admin',
  'it_manager',
  'engineer',
  'technician',
  'viewer',
  'auditor',
];

export interface MemberSummary {
  id: string;
  userId: string;
  email: string;
  /** What the person calls themselves; null until they set it. */
  displayName: string | null;
  role: string;
  status: MembershipStatus;
  createdAt: string;
}

export interface InvitationSummary {
  id: string;
  email: string;
  role: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
}

/**
 * Members and invitations are separate paged lists (`GET /v1/memberships`,
 * `GET /v1/invitations`), each with its own cursor and sort.
 */

/** Resources that can be archived (D-09). */
export type ArchivableResource = 'customer' | 'project' | 'site' | 'asset' | 'network' | 'connection';

export const ARCHIVABLE_RESOURCES: readonly ArchivableResource[] = [
  'customer',
  'project',
  'site',
  'asset',
  'network',
  'connection',
];

export interface ArchiveResult {
  resource: ArchivableResource;
  id: string;
  archivedAt: string | null;
}

export interface DocumentStoragePolicy {
  bucket: string;
  maxBytes: number;
  allowedMimeTypes: string[];
}

/**
 * One row of the audit trail: who changed what, and when.
 *
 * `action` is the dotted name the use case wrote (`site.renamed`), `targetType`
 * and `targetId` point at the row it touched, and `actorEmail` is the address of
 * the person who did it, joined for display because a uuid answers nothing a
 * person asked.
 */
export interface AuditEventSummary {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  outcome: 'success' | 'failure';
  actorUserId: string | null;
  actorEmail: string | null;
  requestId: string | null;
  createdAt: string;
}

/**
 * Pagination contract shared by every list endpoint.
 *
 * Requests carry `?limit` (1..100, default 25), `?cursor` (opaque, returned as
 * `page.nextCursor`), `?sort` (an allowlist per resource), `?direction` and an
 * optional `?q` substring search. Responses are `{ data, page }`. A list never
 * returns the whole table by default, and `total` is the size of the filtered
 * set, so a screen can say "25 of 214" without a second call.
 */
export interface PageInfo {
  limit: number;
  total: number;
  nextCursor: string | null;
}

export interface PagedData<T> {
  data: T[];
  page: PageInfo;
}

/* ---------------------------------------------------------------------------
 * Search
 *
 * One query that finds the records a technician is looking for, whatever kind of
 * thing it is. Rows are shaped for a list the UI can render without knowing five
 * different summaries: a type, a title, one line of context, the field that
 * matched, and where the record sits.
 * ------------------------------------------------------------------------- */

export type SearchEntityType = 'asset' | 'site' | 'customer' | 'network' | 'document' | 'connection';

export const SEARCH_ENTITY_TYPES: readonly SearchEntityType[] = [
  'asset',
  'site',
  'customer',
  'network',
  'document',
  'connection',
];

/** The field the search term matched, so a result can say why it is here. */
export type SearchMatchField =
  | 'name'
  | 'assetTag'
  | 'serialNumber'
  | 'ipAddress'
  | 'macAddress'
  | 'cidr'
  | 'title'
  | 'filename'
  | 'label'
  | 'device';

export interface SearchHit {
  type: SearchEntityType;
  id: string;
  title: string;
  /** One line of context: an asset's tag and serial, a site's customer, a segment's CIDR. */
  subtitle: string | null;
  matched: SearchMatchField;
  /** The site the record belongs to, when it has one. */
  siteId: string | null;
  /** The customer the record belongs to, when it has one. */
  customerId: string | null;
  /**
   * Where a screen should open this record today. Exact for a customer; the other
   * types land on their list, because they have no single-record screen yet.
   */
  href: string;
}

export interface SearchResults {
  query: string;
  hits: SearchHit[];
  /** True when more records matched than the limit returned. */
  truncated: boolean;
  /** The types actually searched: a type the caller cannot read is left out. */
  searchedTypes: SearchEntityType[];
}

/**
 * A login stored for one asset. The secret is not part of this type: it exists in one
 * response only, the reveal, and nowhere a list can reach.
 */
export interface AssetCredentialSummary {
  id: string;
  assetId: string;
  /** What the login is for, e.g. "Web admin". Unique per asset. */
  label: string;
  username: string;
  createdAt: string;
  updatedAt: string;
  /** When this credential was last revealed, and by whom is in the audit trail. */
  lastRevealedAt: string | null;
}

/** The one response that carries a password. It is shown once and not stored by the client. */
export interface RevealedCredential {
  id: string;
  assetId: string;
  username: string;
  secret: string;
  revealedAt: string;
}
