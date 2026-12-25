/**
 * A small table-and-text layout on top of the hand-written PDF writer.
 *
 * The report needs three things a plain text flow cannot give it: a header band on
 * every page, a table whose header row repeats on each page it continues onto, and
 * "page n of m" in the footer. So the document is described as blocks - heading,
 * paragraph, table - and this file turns those into pages.
 *
 * Fonts are the base-14 Helvetica pair, which every reader has, so nothing is embedded
 * and the file carries no script, no image and no link.
 */

const PAGE_WIDTH = 595.28; // A4 at 72 dpi
const PAGE_HEIGHT = 841.89;

/** Helvetica advance widths for ASCII 32..126, in 1/1000 em. */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];

/** Helvetica-Bold advance widths for ASCII 32..126, in 1/1000 em. */
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584,
];

export type Font = 'regular' | 'bold';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const INK: Rgb = { r: 0.11, g: 0.13, b: 0.18 };
export const MUTED: Rgb = { r: 0.42, g: 0.46, b: 0.52 };
export const HAIRLINE: Rgb = { r: 0.85, g: 0.87, b: 0.9 };
export const BAND: Rgb = { r: 0.94, g: 0.95, b: 0.97 };
export const BRAND_BAND: Rgb = { r: 0.09, g: 0.13, b: 0.2 };

/** Width of `text` in points, measured with the font it will be set in. */
export function measure(text: string, size: number, font: Font = 'regular'): number {
  const table = font === 'bold' ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const char of text) {
    const code = char.charCodeAt(0);
    units += code >= 32 && code <= 126 ? (table[code - 32] ?? 556) : 556;
  }
  return (units / 1000) * size;
}

/** Text as the base-14 fonts carry it: WinAnsi, so anything else becomes "?". */
export function escapeText(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code === 10 || code === 13) out += ' ';
    else if (code >= 32 && code <= 126) out += char === '\\' || char === '(' || char === ')' ? `\\${char}` : char;
    else out += '?';
  }
  return out;
}

export function wrap(text: string, size: number, maxWidth: number, font: Font = 'regular'): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/).filter((part) => part !== '')) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (measure(candidate, size, font) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current !== '') lines.push(current);
    if (measure(word, size, font) > maxWidth) {
      let chunk = '';
      for (const char of word) {
        if (measure(chunk + char, size, font) > maxWidth) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      current = chunk;
    } else {
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/** `text` cut to fit one cell, with an ellipsis: a table cell never wraps. */
export function fit(text: string, size: number, maxWidth: number, font: Font = 'regular'): string {
  if (measure(text, size, font) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && measure(`${cut}...`, size, font) > maxWidth) cut = cut.slice(0, -1);
  return `${cut}...`;
}

export interface Column {
  header: string;
  width: number;
}

type Op = string;

export class ReportLayout {
  private readonly pages: Op[][] = [[]];
  private page = 0;
  private cursor = 0;
  private readonly left = 48;
  private readonly right = PAGE_WIDTH - 48;
  private readonly top = 92;
  private readonly bottom = PAGE_HEIGHT - 58;

  constructor(
    private readonly brand: string,
    private readonly title: string,
    private readonly footerNote: string,
  ) {
    this.drawHeader();
    this.cursor = this.top;
  }

  private get contentWidth(): number {
    return this.right - this.left;
  }

  private drawHeader(): void {
    this.op(`0.09 0.13 0.2 rg 0 0 ${PAGE_WIDTH.toFixed(2)} 52 re f`);
    this.op(`${INK.r} ${INK.g} ${INK.b} rg`);
    this.text(this.left, 32, this.brand, 12, 'bold', { r: 1, g: 1, b: 1 });
    this.text(this.right - measure(this.title, 8.5), 32, this.title, 8.5, 'regular', {
      r: 0.78,
      g: 0.82,
      b: 0.88,
    });
  }

  private drawFooter(): void {
    const y = PAGE_HEIGHT - 40;
    this.op(`${HAIRLINE.r} ${HAIRLINE.g} ${HAIRLINE.b} RG 0.6 w ${this.left} ${(PAGE_HEIGHT - y).toFixed(2)} m ${this.right} ${(PAGE_HEIGHT - y).toFixed(2)} l S`);
    this.text(this.left, y + 12, this.footerNote, 7.5, 'regular', MUTED);
    const label = `Page ${this.page + 1} of ${this.pages.length}`;
    this.text(this.right - measure(label, 7.5), y + 12, label, 7.5, 'regular', MUTED);
  }

  private op(value: string): void {
    (this.pages[this.page] as Op[]).push(value);
  }

  private text(x: number, y: number, value: string, size: number, font: Font, color: Rgb = INK): void {
    const face = font === 'bold' ? '/F2' : '/F1';
    this.op(
      `BT ${color.r} ${color.g} ${color.b} rg ${face} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${(PAGE_HEIGHT - y).toFixed(2)} Tm (${escapeText(value)}) Tj ET`,
    );
  }

  private breakPage(): void {
    this.page += 1;
    this.pages.push([]);
    this.drawHeader();
    this.cursor = this.top;
  }

  private need(height: number): void {
    if (this.cursor + height <= this.bottom) return;
    this.breakPage();
  }

  space(height: number): void {
    this.cursor += height;
  }

  heading(text: string): void {
    this.need(70);
    this.cursor += 10;
    this.text(this.left, this.cursor + 6, text, 14, 'bold');
    this.cursor += 14;
    this.op(`${HAIRLINE.r} ${HAIRLINE.g} ${HAIRLINE.b} RG 0.8 w ${this.left} ${(PAGE_HEIGHT - this.cursor).toFixed(2)} m ${this.right} ${(PAGE_HEIGHT - this.cursor).toFixed(2)} l S`);
    this.cursor += 12;
  }

  subheading(text: string): void {
    // A subheading owns what follows it: room for its own line, a table header and two
    // rows, so a heading never sits alone at the foot of a page with its table overleaf.
    this.need(96);
    this.cursor += 6;
    this.text(this.left, this.cursor + 6, text, 10.5, 'bold');
    this.cursor += 18;
  }

  paragraph(text: string, size = 9, color: Rgb = INK): void {
    for (const line of wrap(text, size, this.contentWidth)) {
      this.need(size + 5);
      this.text(this.left, this.cursor + size, line, size, 'regular', color);
      this.cursor += size + 3.5;
    }
  }

  /** A label on the left, a value that wraps on the right. */
  fact(label: string, value: string): void {
    const size = 9;
    const labelWidth = 120;
    const lines = wrap(value, size, this.contentWidth - labelWidth);
    this.need(lines.length * (size + 4) + 2);
    this.text(this.left, this.cursor + size, label, size, 'regular', MUTED);
    lines.forEach((line, index) => {
      this.text(this.left + labelWidth, this.cursor + size + index * (size + 4), line, size, 'regular');
    });
    this.cursor += lines.length * (size + 4) + 1;
  }

  /**
   * A table: the header row is redrawn on every page the table continues onto, and a
   * row is never split across a page break.
   */
  table(columns: Column[], rows: string[][], emptyNote?: string): void {
    const size = 8.5;
    const lineHeight = size + 4;
    const headerHeight = 17;

    if (rows.length === 0) {
      if (emptyNote) this.paragraph(emptyNote, 9, MUTED);
      return;
    }

    const drawHeader = (): void => {
      this.op(
        `${BAND.r} ${BAND.g} ${BAND.b} rg ${this.left} ${(PAGE_HEIGHT - this.cursor - headerHeight).toFixed(2)} ${this.contentWidth.toFixed(2)} ${headerHeight} re f`,
      );
      let x = this.left + 5;
      for (const column of columns) {
        this.text(x, this.cursor + 11.5, fit(column.header.toUpperCase(), 7.5, column.width - 10, 'bold'), 7.5, 'bold', MUTED);
        x += column.width;
      }
      this.cursor += headerHeight;
    };

    this.need(headerHeight + lineHeight);
    drawHeader();

    for (const row of rows) {
      // A cell wraps rather than being cut: a client must never read "Not reco..."
      // and have to guess the rest. The row is as tall as its tallest cell, and it
      // moves to the next page whole if it does not fit where it is.
      const cells = columns.map((column, index) => wrap(row[index] ?? '', size, column.width - 10));
      const lines = Math.max(1, ...cells.map((cell) => cell.length));
      const rowHeight = lines * lineHeight + 5;

      if (this.cursor + rowHeight > this.bottom) {
        this.breakPage();
        drawHeader();
      }

      let x = this.left + 5;
      columns.forEach((column, index) => {
        (cells[index] ?? []).forEach((line, lineIndex) => {
          this.text(x, this.cursor + 11 + lineIndex * lineHeight, line, size, 'regular');
        });
        x += column.width;
      });
      this.cursor += rowHeight;
      this.op(`${HAIRLINE.r} ${HAIRLINE.g} ${HAIRLINE.b} RG 0.4 w ${this.left} ${(PAGE_HEIGHT - this.cursor).toFixed(2)} m ${this.right} ${(PAGE_HEIGHT - this.cursor).toFixed(2)} l S`);
    }
    this.cursor += 6;
  }

  /**
   * One device, written as a block rather than a row of eight columns: its identity on
   * one line, its recorded facts underneath, wrapping instead of being cut. It stays on
   * one page, so a block is never split.
   */
  entry(title: string, detail: string): void {
    const size = 9;
    const detailLines = wrap(detail, 8.5, this.contentWidth - 12);
    const height = size + 4 + detailLines.length * 12 + 8;
    this.need(height);
    this.text(this.left, this.cursor + size, title, size, 'bold');
    this.cursor += size + 4;
    for (const line of detailLines) {
      this.text(this.left + 12, this.cursor + 8, line, 8.5, 'regular', MUTED);
      this.cursor += 12;
    }
    this.cursor += 8;
  }

  /** The file, once every page's footer has the true page count. */
  toBuffer(): Buffer {
    const last = this.page;
    const count = this.pages.length;
    for (let index = 0; index < count; index += 1) {
      this.page = index;
      this.drawFooter();
    }
    this.page = last;

    const objects: string[] = [];
    const pageObjects: number[] = [];
    let next = 5;
    for (let index = 0; index < count; index += 1) {
      pageObjects.push(next);
      next += 2;
    }
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = `<< /Type /Pages /Kids [${pageObjects.map((n) => `${n} 0 R`).join(' ')}] /Count ${count} >>`;
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    this.pages.forEach((ops, index) => {
      const pageNumber = pageObjects[index] as number;
      const content = ops.join('\n');
      objects[pageNumber] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageNumber + 1} 0 R >>`;
      objects[pageNumber + 1] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
    });

    const chunks: Buffer[] = [];
    let offset = 0;
    const push = (value: string): void => {
      const buffer = Buffer.from(value, 'latin1');
      chunks.push(buffer);
      offset += buffer.length;
    };
    push('%PDF-1.4\n');
    const offsets: number[] = [];
    for (let number = 1; number < objects.length; number += 1) {
      const body = objects[number];
      if (body === undefined) continue;
      offsets[number] = offset;
      push(`${number} 0 obj\n${body}\nendobj\n`);
    }
    const startxref = offset;
    const size = objects.length;
    let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let number = 1; number < size; number += 1) {
      table += `${String(offsets[number] ?? 0).padStart(10, '0')} 00000 n \n`;
    }
    push(table);
    push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`);
    return Buffer.concat(chunks);
  }
}
