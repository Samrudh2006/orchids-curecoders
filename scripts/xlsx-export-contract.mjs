/**
 * Contract test for the server-side .xlsx export (exceljs).
 * Mirrors what server.js does: a workbook, a named worksheet, a header row with
 * bold styling, data rows, and a buffer write. Prints the parsed shape back so a
 * version change that drops styling or alters sheet structure is visible.
 */
import assert from 'node:assert';
import ExcelJS from 'exceljs';

const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Executive Summary');
ws.columns = [{ header: 'Metric', key: 'metric' }, { header: 'Value', key: 'value' }];
ws.getRow(1).font = { bold: true };
ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
ws.addRow(['Sources analysed', 12]);
ws.addRow(['Sentiment', 'positive']);

const buf = await wb.xlsx.writeBuffer();
const bytes = Buffer.from(buf);
assert.ok(bytes.length > 3000, `xlsx too small: ${bytes.length}`);
assert.strictEqual(bytes.slice(0, 2).toString('latin1'), 'PK', 'not a zip package');
const t = bytes.toString('latin1');
assert.ok(t.includes('xl/workbook.xml'), 'workbook.xml missing');
assert.ok(t.includes('xl/worksheets/sheet1.xml'), 'sheet1.xml missing');

// read it back to confirm the cells survive a round trip
const wb2 = new ExcelJS.Workbook();
await wb2.xlsx.load(bytes);
const s2 = wb2.getWorksheet('Executive Summary');
const rows = [];
s2.eachRow((row) => rows.push(row.values.slice(1)));
const headerBold = s2.getRow(1).font?.bold === true;
const headerFill = s2.getRow(1).fill?.fgColor?.argb || null;
console.log(`PASS xlsx export contract: ${bytes.length} bytes, rows=${JSON.stringify(rows)}, headerBold=${headerBold}, headerFill=${headerFill}`);
