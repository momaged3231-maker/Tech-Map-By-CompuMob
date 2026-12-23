export interface PutObjectInput {
  path: string;
  contentType: string;
  bytes: Buffer;
}

/**
 * The private bucket, behind a port so the service can be tested without Supabase
 * and so the privileged credential has exactly one reader.
 */
export interface DocumentStoragePort {
  put(input: PutObjectInput): Promise<void>;
  signedUrl(input: { path: string; expiresInSeconds: number }): Promise<string>;
}

export const DOCUMENT_STORAGE = Symbol('DOCUMENT_STORAGE');
