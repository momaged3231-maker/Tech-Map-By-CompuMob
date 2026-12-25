import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { AddressService } from './application/address.service';
import { AssetImportService } from './application/asset-import.service';
import { AssetService } from './application/asset.service';
import { CatalogService } from './application/catalog.service';
import { InterfaceService } from './application/interface.service';
import { NvrChannelService } from './application/nvr-channel.service';
import { AssetRepository } from './infrastructure/asset.repository';
import { CatalogRepository } from './infrastructure/catalog.repository';
import { InterfaceRepository } from './infrastructure/interface.repository';
import { NvrChannelRepository } from './infrastructure/nvr-channel.repository';
import { AddressesController } from './presentation/addresses.controller';
import { AssetsController } from './presentation/assets.controller';
import { CatalogController } from './presentation/catalog.controller';
import { InterfacesController } from './presentation/interfaces.controller';
import { AssetRecorderController, NvrChannelsController } from './presentation/nvr-channels.controller';

/**
 * Phase 2 slice B: assets, their network interfaces and the addresses on them.
 */
@Module({
  imports: [AuthModule],
  controllers: [
    AssetsController,
    CatalogController,
    InterfacesController,
    AddressesController,
    NvrChannelsController,
    AssetRecorderController,
  ],
  providers: [
    AssetService,
    AssetImportService,
    CatalogService,
    InterfaceService,
    AddressService,
    NvrChannelService,
    NvrChannelRepository,
    AssetRepository,
    CatalogRepository,
    InterfaceRepository,
    TenantContextService,
    RequestContextFactory,
  ],
})
export class InventoryModule {}
