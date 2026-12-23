import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { DocumentService } from './application/document.service';
import { DOCUMENT_STORAGE } from './application/document-storage.port';
import { DocumentRepository } from './infrastructure/document.repository';
import { SupabaseDocumentStorage } from './infrastructure/supabase-document-storage';
import { DocumentsController } from './presentation/documents.controller';

/**
 * Phase 2 slice C: documents in the private bucket, and their links to assets and
 * sites. The storage adapter is the only reader of the service-role key.
 */
@Module({
  imports: [AuthModule],
  controllers: [DocumentsController],
  providers: [
    DocumentService,
    DocumentRepository,
    TenantContextService,
    RequestContextFactory,
    { provide: DOCUMENT_STORAGE, useClass: SupabaseDocumentStorage },
  ],
})
export class DocumentsModule {}
