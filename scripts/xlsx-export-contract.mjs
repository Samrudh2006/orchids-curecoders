/**
 * Contract test for the client-side .xlsx export (exceljs via services/excelReport.js).
 *
 * The client export used to go through SheetJS; it now builds the same workbook
 * with exceljs so the app ships one spreadsheet library. This test pins the
 * things a version change can silently break: the zip package, the sheet names,
 * the header row styling, the cell values, and the column widths.
 */
import assert from 'node:assert';
import ExcelJS from 'exceljs';
import { buildExcelReportBlob } from '../services/excelReport.js';

const sheets = [
  {
    name: 'Executive Summary',
    widths: [25, 80],
    rows: [
      ['CureCoders AI Research Report', ''],
      ['Query', 'CDMO capacity in India'],
      ['Executive Summary', 'Line one.\nLine two.'],
    ],
  },
  {
    name: 'Key Metrics',
    widths: [25, 20, 15],
    rows: [
      ['KPI', 'Value', 'Unit'],
      ['Market Size', '$4.2B', 'USD'],
      ['Agents Completed', 6, 'Count'],
    ],
  },
  { name: 'MARKET_DATA', widths: [25, 25], rows: [['Metric', 'Value'], ['CAGR', '11.4%']] },
];

const blob = await buildExcelReportBlob({ title: 'CureCoders Report', sheets });
assert.strictEqual(
  blob.type,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'wrong blob mime type',
);
const bytes = Buffer.from(await blob.arrayBuffer());
assert.ok(bytes.length > 3000, `xlsx too small: ${bytes.length}`);
assert.strictEqual(bytes.slice(0, 2).toString('latin1'), 'PK', 'not a zip package');
const raw = bytes.toString('latin1');
assert.ok(raw.includes('xl/workbook.xml'), 'workbook.xml missing');

const wb = new ExcelJS.Workbook();
await wb.xlsx.load(bytes);

const names = wb.worksheets.map((w) => w.name);
assert.deepStrictEqual(names, ['Executive Summary', 'Key Metrics', 'MARKET_DATA'], `sheets: ${names}`);

const summary = wb.getWorksheet('Executive Summary');
assert.strictEqual(summary.getCell('A1').value, 'CureCoders AI Research Report');
assert.strictEqual(summary.getCell('B2').value, 'CDMO capacity in India');
assert.strictEqual(summary.getCell('B3').value, 'Line one.\nLine two.');
assert.strictEqual(summary.getRow(1).font?.bold, true, 'header row lost bold');
assert.strictEqual(summary.getRow(1).fill?.fgColor?.argb, 'FF1F3864', 'header row lost fill');
assert.ok(summary.getColumn(1).width >= 20, `column width lost: ${summary.getColumn(1).width}`);

const metrics = wb.getWorksheet('Key Metrics');
assert.strictEqual(metrics.getCell('B3').value, 6, 'numeric cell did not survive');
assert.deepStrictEqual(metrics.getRow(1).values.slice(1), ['KPI', 'Value', 'Unit']);

// sheet names that Excel would reject get sanitised, not thrown away
const odd = await buildExcelReportBlob({
  title: 'x',
  sheets: [{ name: 'A/B:C*D?E[F]G'.repeat(3), rows: [['h'], ['v']] }],
});
const wb2 = new ExcelJS.Workbook();
await wb2.xlsx.load(Buffer.from(await odd.arrayBuffer()));
const oddName = wb2.worksheets[0].name;
assert.ok(oddName.length <= 31, `sheet name too long: ${oddName.length}`);
assert.ok(!/[\\/*?[\]:]/.test(oddName), `sheet name has illegal chars: ${oddName}`);

console.log(
  `PASS xlsx export contract: ${bytes.length} bytes, sheets=${JSON.stringify(names)}, ` +
    `headerBold=true, headerFill=FF1F3864, numeric cell ok, long/illegal sheet name -> ${oddName}`,
);
