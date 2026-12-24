import { ASSET_STATUSES, type AssetStatus } from '@techmap/contracts';

/**
 * Reading a spreadsheet of assets, and saying exactly what is wrong with it.
 *
 * This module is pure: it takes the text of a CSV file and returns either the rows to
 * import or the problems that stop it. Nothing here touches a database, so the rules
 * are testable on their own, and the preview and the import run through the same
 * function - a preview that says "42 rows look fine" cannot disagree with the import
 * that follows it.
 *
 * The parser is deliberately small but not naive: a quoted cell may hold a comma, a
 * quote (doubled) and a line break, which is what a spreadsheet exports when someone
 * types a note. Treating those as separators would silently shift every later column.
 */

/** A file larger than this is a mistake, not an import. */
export const MAX_IMPORT_ROWS = 500;

/** Columns the import reads. Anything else in the file is ignored and reported. */
export const ASSET_IMPORT_COLUMNS = ['siteid', 'sitename', 'name', 'status', 'serialnumber', 'notes'] as const;

export interface CsvRow {
  /** The line in the file the row started on, so an error can be found by eye. */
  line: number;
  cells: string[];
}

export interface CsvTable {
  header: string[];
  rows: CsvRow[];
}

export interface AssetImportRow {
  line: number;
  siteId: string | null;
  siteName: string | null;
  name: string;
  status: AssetStatus;
  serialNumber: string | null;
  notes: string | null;
}

export interface ImportProblem {
  /** 0 means the file as a whole, not one row. */
  line: number;
  field: string;
  message: string;
}

export interface AssetImportPlan {
  rows: AssetImportRow[];
  problems: ImportProblem[];
  /** Columns present in the file that this import does not read. */
  ignoredColumns: string[];
}

/**
 * Splits CSV text into a header and rows.
 *
 * Quoted cells are the whole reason this is not a `split(',')`: a note with a comma
 * in it is normal, and a note with a line break in it happens. A quote inside a quoted
 * cell is written twice, which is the format's own escape.
 */
export function parseCsv(text: string): CsvTable {
  const source = text.replace(/^\uFEFF/, '');
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endCell = (): void => {
    cells.push(cell);
    cell = '';
  };
  const endRow = (): void => {
    endCell();
    // A blank line is not a row; a line of empty cells is, and the validator rejects it
    // with a message the reader can act on.
    if (cells.some((value) => value.trim() !== '')) rows.push({ line: rowLine, cells });
    cells = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        if (character === '\n') line += 1;
        cell += character;
      }
      continue;
    }

    if (character === '"' && cell === '') {
      quoted = true;
      continue;
    }
    if (character === ',') {
      endCell();
      continue;
    }
    if (character === '\r') {
      continue;
    }
    if (character === '\n') {
      endRow();
      line += 1;
      rowLine = line;
      continue;
    }
    cell += character;
  }

  // A file that does not end with a newline still has a last row.
  if (cell !== '' || cells.length > 0) endRow();

  const [firstRow, ...rest] = rows;
  return {
    header: firstRow ? firstRow.cells.map((value) => value.trim().toLowerCase()) : [],
    rows: rest,
  };
}

function columnIndex(header: string[], name: string): number {
  return header.indexOf(name);
}

function cellAt(row: CsvRow, index: number): string {
  if (index < 0) return '';
  return (row.cells[index] ?? '').trim();
}

/**
 * Turns a parsed file into the rows it holds, plus every reason it cannot be imported.
 *
 * Every problem is collected rather than stopping at the first: a person fixing a
 * spreadsheet wants the whole list in one pass, not one error per attempt.
 */
export function planAssetImport(text: string): AssetImportPlan {
  const problems: ImportProblem[] = [];
  const table = parseCsv(text);

  if (table.header.length === 0) {
    return {
      rows: [],
      problems: [{ line: 0, field: 'file', message: 'The file is empty. The first line must be a header row.' }],
      ignoredColumns: [],
    };
  }

  const siteIdIndex = columnIndex(table.header, 'siteid');
  const siteNameIndex = columnIndex(table.header, 'sitename');
  const nameIndex = columnIndex(table.header, 'name');
  const statusIndex = columnIndex(table.header, 'status');
  const serialIndex = columnIndex(table.header, 'serialnumber');
  const notesIndex = columnIndex(table.header, 'notes');

  if (nameIndex < 0) {
    problems.push({ line: 1, field: 'header', message: 'The file needs a "name" column.' });
  }
  if (siteIdIndex < 0 && siteNameIndex < 0) {
    problems.push({
      line: 1,
      field: 'header',
      message: 'The file needs a "siteId" or a "siteName" column, so each asset lands on a site.',
    });
  }

  const ignoredColumns = table.header.filter(
    (column) => column !== '' && !(ASSET_IMPORT_COLUMNS as readonly string[]).includes(column),
  );

  if (table.rows.length === 0) {
    problems.push({ line: 0, field: 'file', message: 'The file has a header but no rows.' });
  }
  if (table.rows.length > MAX_IMPORT_ROWS) {
    problems.push({
      line: 0,
      field: 'file',
      message: `The file has ${table.rows.length} rows; the limit for one import is ${MAX_IMPORT_ROWS}.`,
    });
  }

  if (problems.length > 0) {
    return { rows: [], problems, ignoredColumns };
  }

  const rows: AssetImportRow[] = [];
  const seen = new Map<string, number>();

  for (const row of table.rows) {
    const name = cellAt(row, nameIndex);
    const siteId = cellAt(row, siteIdIndex);
    const siteName = cellAt(row, siteNameIndex);
    const status = cellAt(row, statusIndex).toLowerCase() || 'active';
    const serialNumber = cellAt(row, serialIndex);
    const notes = cellAt(row, notesIndex);

    if (name === '') {
      problems.push({ line: row.line, field: 'name', message: 'This row has no asset name.' });
    } else if (name.length > 200) {
      problems.push({ line: row.line, field: 'name', message: 'The name is longer than 200 characters.' });
    }

    if (siteId === '' && siteName === '') {
      problems.push({ line: row.line, field: 'site', message: 'This row names no site.' });
    }
    if (siteId !== '' && !/^[0-9a-f-]{36}$/i.test(siteId)) {
      problems.push({ line: row.line, field: 'siteId', message: 'That is not a site id.' });
    }

    if (!(ASSET_STATUSES as readonly string[]).includes(status)) {
      problems.push({
        line: row.line,
        field: 'status',
        message: `"${status}" is not a status. Use one of: ${ASSET_STATUSES.join(', ')}.`,
      });
    }
    if (serialNumber.length > 120) {
      problems.push({ line: row.line, field: 'serialNumber', message: 'The serial number is longer than 120 characters.' });
    }
    if (notes.length > 2000) {
      problems.push({ line: row.line, field: 'notes', message: 'The note is longer than 2000 characters.' });
    }

    // Two rows for the same site and name is almost always a paste accident, and the
    // second one would either fail the import or create a duplicate nobody wanted.
    const key = `${(siteId || siteName).toLowerCase()}\u0000${name.toLowerCase()}`;
    const first = seen.get(key);
    if (first !== undefined && name !== '') {
      problems.push({
        line: row.line,
        field: 'name',
        message: `This is the same asset as line ${first}; remove one of them.`,
      });
    } else {
      seen.set(key, row.line);
    }

    rows.push({
      line: row.line,
      siteId: siteId === '' ? null : siteId,
      siteName: siteName === '' ? null : siteName,
      name,
      status: status as AssetStatus,
      serialNumber: serialNumber === '' ? null : serialNumber,
      notes: notes === '' ? null : notes,
    });
  }

  // The rows come back even when some of them are wrong: the preview shows the table
  // with the bad rows marked, and the import refuses the file while any problem
  // remains. Dropping the rows here would leave a preview with nothing to look at.
  return { rows, problems, ignoredColumns };
}

/** A file to download as the template, so the header cannot be guessed wrong. */
export function assetImportTemplate(): string {
  return [
    'siteId,siteName,name,status,serialNumber,notes',
    ',Head office,Core switch,active,SN-001,Uplink to the ISP router',
    ',Head office,Lobby access point,active,,Mounted above reception',
    '',
  ].join('\n');
}
