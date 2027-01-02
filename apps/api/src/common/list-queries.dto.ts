import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ASSET_CATEGORIES, type AssetCategory } from '@techmap/contracts';

/**
 * List queries as classes, so the global ValidationPipe can see them.
 *
 * Until now every list endpoint took `RawPageQuery & { siteId?: string }`: a TypeScript
 * type, which exists only at compile time. The pipe had nothing to validate, so a
 * `?includeArchived=yes` silently meant false, a `?siteId=not-a-uuid` reached SQL and
 * came back as a 500, and an unknown query key was ignored.
 *
 * Two rules shape this file:
 *  - every field stays a string. `parsePageQuery` owns pagination, cursor decoding and
 *    the per-resource sort allowlist, and it is the only place that knows them; this
 *    layer only rejects what no endpoint could mean.
 *  - whitelist + forbidNonWhitelisted (app.setup.ts) then turns an unknown query key
 *    into a 400, which is what makes the DTOs worth having.
 */
export class PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @Matches(/^\d+$/, { message: 'limit must be a whole number.' })
  limit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  sort?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'direction must be asc or desc.' })
  direction?: 'asc' | 'desc';

  /** `count=false` skips the count query and answers with total: null. */
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'count must be true or false.' })
  count?: string;
}

/** A list that can also show archived records. */
export class ArchivablePageQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'includeArchived must be true or false.' })
  includeArchived?: string;
}

export class ListCustomersQueryDto extends ArchivablePageQueryDto {}

export class ListSitesQueryDto extends ArchivablePageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'customerId must be a UUID.' })
  customerId?: string;
}

export class ListProjectsQueryDto extends ArchivablePageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'customerId must be a UUID.' })
  customerId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;
}

export class ListProjectSitesQueryDto extends PageQueryDto {}

export class ListLocationsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;
}

export class ListAssetsQueryDto extends ArchivablePageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;

  @IsOptional()
  @IsIn(ASSET_CATEGORIES)
  category?: AssetCategory;
}

export class ListInterfacesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'assetId must be a UUID.' })
  assetId?: string;
}

export class ListAddressesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'interfaceId must be a UUID.' })
  interfaceId?: string;
}

export class ListManufacturersQueryDto extends PageQueryDto {}

export class ListDeviceModelsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'manufacturerId must be a UUID.' })
  manufacturerId?: string;
}

export class ListDocumentsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'assetId must be a UUID.' })
  assetId?: string;

  @IsOptional()
  @IsIn(['true', 'false'], { message: 'includeSuperseded must be true or false.' })
  includeSuperseded?: string;
}

export class ListDocumentLinksQueryDto extends PageQueryDto {}

export class ListDiagramsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;
}

export class ListNodesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'diagramId must be a UUID.' })
  diagramId?: string;
}

export class ListEdgesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'diagramId must be a UUID.' })
  diagramId?: string;
}

export class ListNetworksQueryDto extends ArchivablePageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;
}

export class ListSegmentsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'networkId must be a UUID.' })
  networkId?: string;
}

export class ListSegmentMembersQueryDto extends PageQueryDto {}

export class ListVlansQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;
}

export class ListConnectionsQueryDto extends ArchivablePageQueryDto {
  @IsOptional()
  @IsUUID(undefined, { message: 'siteId must be a UUID.' })
  siteId?: string;

  /** Only the connections this asset takes part in, whether as a whole device or on a port. */
  @IsOptional()
  @IsUUID(undefined, { message: 'assetId must be a UUID.' })
  assetId?: string;
}

export class ListMembershipsQueryDto extends PageQueryDto {}

export class ListInvitationsQueryDto extends PageQueryDto {}

export class ListAuditQueryDto extends PageQueryDto {}
