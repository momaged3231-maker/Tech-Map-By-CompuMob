import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DIAGRAM_SHAPES, EDGE_KINDS, type DiagramShape, type EdgeKind } from '@techmap/contracts';

export class CreateDiagramDto {
  @IsUUID()
  siteId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateDiagramDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class CreateNodeDto {
  @IsUUID()
  diagramId!: string;

  @IsOptional()
  @IsUUID()
  assetId?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;

  @IsOptional()
  @IsIn(DIAGRAM_SHAPES)
  shape?: DiagramShape;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  pageNumber?: number;

  @IsOptional()
  @IsNumber()
  x?: number;

  @IsOptional()
  @IsNumber()
  y?: number;
}

export class UpdateNodeDto {
  @IsOptional()
  @IsUUID()
  assetId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label?: string;

  @IsOptional()
  @IsIn(DIAGRAM_SHAPES)
  shape?: DiagramShape;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  pageNumber?: number;

  @IsOptional()
  @IsNumber()
  x?: number;

  @IsOptional()
  @IsNumber()
  y?: number;
}

export class CreateEdgeDto {
  @IsUUID()
  diagramId!: string;

  @IsUUID()
  fromNodeId!: string;

  @IsUUID()
  toNodeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;

  @IsOptional()
  @IsIn(EDGE_KINDS)
  kind?: EdgeKind;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  pageNumber?: number;
}

export class UpdateEdgeDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;

  @IsOptional()
  @IsIn(EDGE_KINDS)
  kind?: EdgeKind;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  pageNumber?: number;
}
