import { DOCUMENT_ALLOWED_MIME_TYPES, DOCUMENT_MAX_BYTES } from '@techmap/contracts';

export interface DocumentPolicy {
  maxBytes: number;
  allowedMimeTypes: readonly string[];
}

/**
 * The limits the API enforces, overridable by environment so they can be set below
 * a bucket's own limits rather than assumed. A value that does not parse is ignored
 * in favour of the default, so a typo cannot open the door.
 */
/**
 * The policy as a value the service takes, so a unit test pins the limits it is
 * testing instead of inheriting DOCUMENT_MAX_BYTES and DOCUMENT_ALLOWED_MIME_TYPES
 * from whatever machine happens to run it. The default is still documentPolicy().
 */
export const DOCUMENT_POLICY = Symbol('DOCUMENT_POLICY');

export function documentPolicy(env: NodeJS.ProcessEnv = process.env): DocumentPolicy {
  const configuredMax = Number(env.DOCUMENT_MAX_BYTES ?? '');
  const maxBytes = Number.isFinite(configuredMax) && configuredMax > 0 ? Math.floor(configuredMax) : DOCUMENT_MAX_BYTES;
  const configured = (env.DOCUMENT_ALLOWED_MIME_TYPES ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return {
    maxBytes,
    allowedMimeTypes: configured.length > 0 ? configured : DOCUMENT_ALLOWED_MIME_TYPES,
  };
}

export interface UploadCandidate {
  filename: string;
  mimeType: string;
  bytes: Buffer;
}

export interface UploadProblem {
  code: string;
  message: string;
}

/**
 * Server-side validation of an upload. The browser's Content-Type is a claim, so
 * the first bytes of the file are checked against the type the caller declared:
 * a renamed executable does not pass as a PDF. Text types are checked for binary
 * content instead, because they have no signature.
 */
function startsWith(bytes: Buffer, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

/**
 * Text has no signature, so it is checked for the thing that makes a file not text:
 * a NUL byte in the opening window. A binary renamed to .csv does not pass.
 */
function looksLikeText(bytes: Buffer): boolean {
  return !bytes.subarray(0, 4096).includes(0x00);
}

/**
 * A DOCX or XLSX is a zip container. The zip header alone proves nothing (any
 * archive starts with it), so this also requires the OOXML content-types part and
 * the main part for that flavour. Entry names sit uncompressed in the central
 * directory, so they are present in the bytes even when the entries are deflated.
 * This is a name-level check: it proves the container carries the OOXML parts, not
 * that every part inside is well formed.
 */
function isOoxml(bytes: Buffer, mainPart: string): boolean {
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return false;
  return (
    bytes.includes(Buffer.from('[Content_Types].xml', 'latin1')) && bytes.includes(Buffer.from(mainPart, 'latin1'))
  );
}

const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  'application/pdf': (bytes) => startsWith(bytes, [0x25, 0x50, 0x44, 0x46]),
  'image/png': (bytes) => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]),
  'image/jpeg': (bytes) => startsWith(bytes, [0xff, 0xd8, 0xff]),
  'image/webp': (bytes) => startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8),
  'text/plain': looksLikeText,
  'text/csv': looksLikeText,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (bytes) => isOoxml(bytes, 'word/document.xml'),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (bytes) => isOoxml(bytes, 'xl/workbook.xml'),
};

/**
 * The multipart part's content type as the browser or client declared it, without
 * parameters and lowercased: "text/csv; charset=utf-8" and "TEXT/CSV" are the same
 * type, and both are what a real client sends.
 */
export function normaliseMimeType(raw: string): string {
  return (raw.split(';')[0] ?? '').trim().toLowerCase();
}

export function inspectUpload(candidate: UploadCandidate, policy: DocumentPolicy = documentPolicy()): UploadProblem | null {
  if (candidate.bytes.length === 0) {
    return { code: 'DOCUMENT_EMPTY', message: 'The file is empty' };
  }
  if (candidate.bytes.length > policy.maxBytes) {
    return {
      code: 'DOCUMENT_TOO_LARGE',
      message: `The file is larger than the ${Math.floor(policy.maxBytes / (1024 * 1024))} MiB limit`,
    };
  }
  const mimeType = normaliseMimeType(candidate.mimeType);
  if (!policy.allowedMimeTypes.includes(mimeType)) {
    return {
      code: 'DOCUMENT_TYPE_NOT_ALLOWED',
      message: `Files of type ${mimeType || 'unknown'} are not accepted. Accepted: ${policy.allowedMimeTypes.join(', ')}`,
    };
  }
  const check = SIGNATURES[mimeType];
  if (check && !check(candidate.bytes)) {
    return { code: 'DOCUMENT_CONTENT_MISMATCH', message: 'The file content does not match its declared type' };
  }
  return null;
}

/** Display only: never used to build a storage path. */
export function safeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200);
  return cleaned.length > 0 ? cleaned : 'file';
}
