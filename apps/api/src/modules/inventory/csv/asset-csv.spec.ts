import { assetImportTemplate, MAX_IMPORT_ROWS, parseCsv, planAssetImport } from './asset-csv';

const HEADER = 'siteId,siteName,name,status,serialNumber,notes';

describe('parseCsv', () => {
  it('reads a plain file into a header and rows', () => {
    const table = parseCsv(`${HEADER}\n,,Core switch,active,SN-1,Uplink\n`);
    expect(table.header).toEqual(['siteid', 'sitename', 'name', 'status', 'serialnumber', 'notes']);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.cells).toEqual(['', '', 'Core switch', 'active', 'SN-1', 'Uplink']);
    expect(table.rows[0]?.line).toBe(2);
  });

  it('keeps a comma inside a quoted note', () => {
    const table = parseCsv(`${HEADER}\n,,Switch,active,,"Rack 4, top unit"\n`);
    expect(table.rows[0]?.cells[5]).toBe('Rack 4, top unit');
  });

  it('keeps a doubled quote and a line break inside a quoted note', () => {
    const table = parseCsv(`${HEADER}\n,,Switch,active,,"He said ""hello""\nsecond line"\n`);
    expect(table.rows[0]?.cells[5]).toBe('He said "hello"\nsecond line');
    expect(table.rows).toHaveLength(1);
  });

  it('reads a file written with CRLF endings, and one with a byte-order mark', () => {
    const table = parseCsv(`\uFEFF${HEADER}\r\n,,Switch,active,,\r\n`);
    expect(table.header[2]).toBe('name');
    expect(table.rows[0]?.cells[2]).toBe('Switch');
  });

  it('reads the last row of a file that does not end with a newline', () => {
    const table = parseCsv(`${HEADER}\n,,Switch,active,,`);
    expect(table.rows).toHaveLength(1);
  });

  it('ignores blank lines instead of reporting them as empty rows', () => {
    const table = parseCsv(`${HEADER}\n\n,,Switch,active,,\n\n`);
    expect(table.rows).toHaveLength(1);
  });
});

describe('planAssetImport', () => {
  it('accepts a file whose rows are all usable, defaulting the status', () => {
    const plan = planAssetImport(
      `${HEADER}\n,Head office,Core switch,,SN-1,\n,Head office,Lobby AP,active,,\n`,
    );

    expect(plan.problems).toEqual([]);
    expect(plan.rows).toEqual([
      {
        line: 2,
        siteId: null,
        siteName: 'Head office',
        name: 'Core switch',
        status: 'active',
        serialNumber: 'SN-1',
        notes: null,
      },
      {
        line: 3,
        siteId: null,
        siteName: 'Head office',
        name: 'Lobby AP',
        status: 'active',
        serialNumber: null,
        notes: null,
      },
    ]);
  });

  it('reports every bad row in one pass, with the line it is on', () => {
    const plan = planAssetImport(
      [
        HEADER,
        ',Head office,Core switch,active,,',
        ',Head office,,active,,',
        ',Head office,Switch,broken,,',
        ',Head office,Router,active,,',
        ',Head office,,active,,',
      ].join('\n'),
    );

    // The rows come back so a preview can show them with the problems marked; the
    // import is what refuses the file.
    expect(plan.rows).toHaveLength(5);
    expect(plan.problems.map((problem) => [problem.line, problem.field])).toEqual([
      [3, 'name'],
      [4, 'status'],
      [6, 'name'],
    ]);
    expect(plan.problems[1]?.message).toContain('Use one of:');
  });

  it('names the duplicate when two rows describe the same asset', () => {
    const plan = planAssetImport(
      `${HEADER}\n,Head office,Core switch,active,,\n,Head office,core switch,active,,\n`,
    );

    expect(plan.problems).toHaveLength(1);
    expect(plan.problems[0]).toMatchObject({ line: 3, field: 'name' });
    expect(plan.problems[0]?.message).toContain('line 2');
  });

  it('refuses a file without a name column, or without any site column', () => {
    const noName = planAssetImport('siteId,status\n,active\n');
    expect(noName.problems.map((problem) => problem.field)).toContain('header');
    expect(noName.problems[0]?.message).toContain('"name"');

    const noSite = planAssetImport('name,status\nSwitch,active\n');
    expect(noSite.problems[0]?.message).toContain('"siteId" or a "siteName"');
  });

  it('refuses an empty file and a header with no rows', () => {
    expect(planAssetImport('').problems[0]?.message).toContain('The file is empty');
    expect(planAssetImport(`${HEADER}\n`).problems[0]?.message).toContain('no rows');
  });

  it('refuses a file over the row limit instead of importing part of it', () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_unused, index) => `,,Switch ${index},active,,`);
    const plan = planAssetImport([HEADER, ...rows].join('\n'));

    expect(plan.rows).toEqual([]);
    expect(plan.problems[0]?.message).toContain(`limit for one import is ${MAX_IMPORT_ROWS}`);
  });

  it('rejects a siteId that is not an id, and reports the columns it ignored', () => {
    const plan = planAssetImport('siteId,siteName,name,status,owner\nhead-office,,Switch,active,Mo\n');

    expect(plan.ignoredColumns).toEqual(['owner']);
    expect(plan.problems[0]).toMatchObject({ line: 2, field: 'siteId' });
  });

  it('gives a template whose header the import accepts', () => {
    const template = assetImportTemplate();
    const plan = planAssetImport(template);
    expect(plan.problems).toEqual([]);
    expect(plan.rows).toHaveLength(2);
  });
});
