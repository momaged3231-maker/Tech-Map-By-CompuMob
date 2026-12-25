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

export interface MembershipSummary {
  tenantId: string;
  role: string;
  status: string;
}

export interface MeData {
  userId: string;
  email?: string;
  /** What the person calls themselves; null until they set it. */
  displayName: string | null;
  aal: 'aal1' | 'aal2';
  mfaRequired: boolean;
  memberships: MembershipSummary[];
}

export type MeResponse = ApiSuccessEnvelope<MeData>;

export interface CustomerSummary {
  id: string;
  name: string;
  createdAt: string;
  /** Set when the record is archived: hidden from lists, never deleted. */
  archivedAt: string | null;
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
  description: string | null;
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

export interface AssetSummary {
  id: string;
  siteId: string;
  assetTag: string;
  name: string;
  status: AssetStatus;
  provenance: Provenance;
  manufacturerId: string | null;
  modelId: string | null;
  serialNumber: string | null;
  notes: string | null;
  createdAt: string;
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
  notes: string | null;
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

export type SearchEntityType = 'asset' | 'site' | 'customer' | 'network' | 'document';

export const SEARCH_ENTITY_TYPES: readonly SearchEntityType[] = [
  'asset',
  'site',
  'customer',
  'network',
  'document',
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
  | 'filename';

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
