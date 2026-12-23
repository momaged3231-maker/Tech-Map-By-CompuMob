import { DOCUMENT_MAX_BYTES } from '@techmap/contracts';
import { inspectUpload, safeFilename } from './upload-policy';

const pdf = Buffer.from('%PDF-1.7\n% test', 'utf8');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const text = Buffer.from('site,rack\nA,1\n', 'utf8');

describe('upload policy', () => {
  it('accepts a real PDF, PNG, docx and text file', () => {
    expect(inspectUpload({ filename: 'a.pdf', mimeType: 'application/pdf', bytes: pdf })).toBeNull();
    expect(inspectUpload({ filename: 'a.png', mimeType: 'image/png', bytes: png })).toBeNull();
    expect(
      inspectUpload({
        filename: 'a.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        bytes: zip,
      }),
    ).toBeNull();
    expect(inspectUpload({ filename: 'a.csv', mimeType: 'text/csv', bytes: text })).toBeNull();
  });

  it('refuses a file whose content does not match its declared type', () => {
    const problem = inspectUpload({ filename: 'a.pdf', mimeType: 'application/pdf', bytes: Buffer.from('MZ\x90\x00') });
    expect(problem?.code).toBe('DOCUMENT_CONTENT_MISMATCH');
  });

  it('refuses a type outside the allowlist', () => {
    const problem = inspectUpload({ filename: 'a.exe', mimeType: 'application/x-msdownload', bytes: pdf });
    expect(problem?.code).toBe('DOCUMENT_TYPE_NOT_ALLOWED');
  });

  it('refuses an empty file and one over the limit', () => {
    expect(inspectUpload({ filename: 'a.pdf', mimeType: 'application/pdf', bytes: Buffer.alloc(0) })?.code).toBe(
      'DOCUMENT_EMPTY',
    );
    const big = Buffer.concat([pdf, Buffer.alloc(DOCUMENT_MAX_BYTES)]);
    expect(inspectUpload({ filename: 'a.pdf', mimeType: 'application/pdf', bytes: big })?.code).toBe(
      'DOCUMENT_TOO_LARGE',
    );
  });

  it('refuses binary content declared as text', () => {
    const problem = inspectUpload({ filename: 'a.txt', mimeType: 'text/plain', bytes: Buffer.from([0x00, 0x01, 0x02]) });
    expect(problem?.code).toBe('DOCUMENT_CONTENT_MISMATCH');
  });

  it('strips a path from the display filename', () => {
    expect(safeFilename('../../etc/passwd')).toBe('passwd');
    expect(safeFilename('site plan (rev 2).pdf')).toBe('site_plan__rev_2_.pdf');
  });
});
