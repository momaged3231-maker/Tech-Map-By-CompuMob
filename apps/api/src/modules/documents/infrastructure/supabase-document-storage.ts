import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { DocumentStoragePort, PutObjectInput } from '../application/document-storage.port';

const BUCKET = 'asset-documents';

/**
 * Supabase Storage over its REST API. The service-role key is read here and
 * nowhere else; it is never returned, logged or forwarded to a client.
 */
@Injectable()
export class SupabaseDocumentStorage implements DocumentStoragePort {
  private credentials(): { url: string; key: string } {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new ServiceUnavailableException({
        message: 'Document storage is not configured',
        code: 'STORAGE_NOT_CONFIGURED',
      });
    }
    return { url: url.replace(/\/$/, ''), key };
  }

  async put(input: PutObjectInput): Promise<void> {
    const { url, key } = this.credentials();
    const response = await fetch(`${url}/storage/v1/object/${BUCKET}/${input.path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': input.contentType,
        'x-upsert': 'false',
      },
      body: new Uint8Array(input.bytes),
    });
    if (!response.ok) {
      throw new ServiceUnavailableException({
        message: 'The storage service rejected the upload',
        code: 'STORAGE_UPLOAD_FAILED',
      });
    }
  }

  async signedUrl(input: { path: string; expiresInSeconds: number }): Promise<string> {
    const { url, key } = this.credentials();
    const response = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${input.path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn: input.expiresInSeconds }),
    });
    if (!response.ok) {
      throw new ServiceUnavailableException({
        message: 'The storage service could not sign the download',
        code: 'STORAGE_SIGN_FAILED',
      });
    }
    const body = (await response.json()) as { signedURL?: string };
    if (!body.signedURL) {
      throw new ServiceUnavailableException({
        message: 'The storage service returned no download URL',
        code: 'STORAGE_SIGN_FAILED',
      });
    }
    return `${url}/storage/v1${body.signedURL}`;
  }
}
