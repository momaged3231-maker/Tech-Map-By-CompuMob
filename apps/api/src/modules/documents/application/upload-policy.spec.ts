import { DOCUMENT_MAX_BYTES } from '@techmap/contracts';
import { inspectUpload, safeFilename } from './upload-policy';

const pdf = Buffer.from('%PDF-1.7\n% test', 'utf8');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const text = Buffer.from('site,rack\nA,1\n', 'utf8');

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The least a DOCX or XLSX has to contain for the name-level check: zip header, content types, main part. */
const ooxml = (mainPart: string) =>
  Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from(`[Content_Types].xml ${mainPart}`, 'latin1'),
  ]);

describe('upload policy', () => {
  it('accepts the image and PDF types the bucket allows', () => {
    expect(inspectUpload({ filename: 'a.pdf', mimeType: 'application/pdf', bytes: pdf })).toBeNull();
    expect(inspectUpload({ filename: 'a.png', mimeType: 'image/png', bytes: png })).toBeNull();
    expect(inspectUpload({ filename: 'a.jpg', mimeType: 'image/jpeg', bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) })).toBeNull();
    expect(
      inspectUpload({
        filename: 'a.webp',
        mimeType: 'image/webp',
        bytes: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]),
      }),
    ).toBeNull();
  });

  it('accepts text, CSV and the two office formats, because a handover arrives as one', () => {
    expect(inspectUpload({ filename: 'a.txt', mimeType: 'text/plain', bytes: text })).toBeNull();
    expect(inspectUpload({ filename: 'a.csv', mimeType: 'text/csv', bytes: text })).toBeNull();
    expect(inspectUpload({ filename: 'a.docx', mimeType: DOCX, bytes: ooxml('word/document.xml') })).toBeNull();
    expect(inspectUpload({ filename: 'a.xlsx', mimeType: XLSX, bytes: ooxml('xl/workbook.xml') })).toBeNull();
  });

  it('takes the declared type without its parameters and in any case', () => {
    expect(inspectUpload({ filename: 'a.csv', mimeType: 'text/csv; charset=utf-8', bytes: text })).toBeNull();
    expect(inspectUpload({ filename: 'a.TXT', mimeType: 'TEXT/PLAIN', bytes: text })).toBeNull();
  });

  it('refuses a binary file renamed to a text type', () => {
    const binary = Buffer.from([0x4d, 0x5a, 0x00, 0x00, 0x01]);
    expect(inspectUpload({ filename: 'a.csv', mimeType: 'text/csv', bytes: binary })?.code).toBe(
      'DOCUMENT_CONTENT_MISMATCH',
    );
  });

  it('refuses a zip that is not the office document it claims to be', () => {
    const plainZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('[Content_Types].xml', 'latin1')]);
    expect(inspectUpload({ filename: 'a.docx', mimeType: DOCX, bytes: plainZip })?.code).toBe('DOCUMENT_CONTENT_MISMATCH');
    const sheetInADocx = ooxml('xl/workbook.xml');
    expect(inspectUpload({ filename: 'a.docx', mimeType: DOCX, bytes: sheetInADocx })?.code).toBe(
      'DOCUMENT_CONTENT_MISMATCH',
    );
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

  it('strips a path from the display filename', () => {
    expect(safeFilename('../../etc/passwd')).toBe('passwd');
    expect(safeFilename('site plan (rev 2).pdf')).toBe('site_plan__rev_2_.pdf');
  });
});
