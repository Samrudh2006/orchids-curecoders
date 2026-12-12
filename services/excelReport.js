/**
 * Builds the CureCoders research report as an .xlsx workbook in the browser.
 *
 * Uses exceljs, the same library the upload parser already uses, so the app
 * ships one spreadsheet library instead of two. Callers pass plain rows; this
 * module owns workbook structure, styling and the Blob so it can be tested
 * outside the React component.
 */
import ExcelJS from 'exceljs';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };

/**
 * @param {{title: string, sheets: Array<{name: string, rows: Array<Array<string|number>>, widths?: number[]}>}} input
 * @returns {Promise<Blob>}
 */
export async function buildExcelReportBlob({ title, sheets }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CureCoders';
  wb.created = new Date();

  for (const sheet of sheets) {
    if (!sheet || !Array.isArray(sheet.rows) || sheet.rows.length === 0) continue;
    const safeName = String(sheet.name || 'Sheet').replace(/[\\/*?[\]:]/g, '').slice(0, 31) || 'Sheet';
    const ws = wb.addWorksheet(safeName);

    sheet.rows.forEach((row) => ws.addRow(row));

    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = HEADER_FILL;

    const widthCount = Math.max(...sheet.rows.map((r) => r.length));
    ws.columns = Array.from({ length: widthCount }, (_, i) => ({ width: sheet.widths?.[i] || 28 }));
  }

  if (wb.worksheets.length === 0) {
    const ws = wb.addWorksheet('Report');
    ws.addRow([title || 'CureCoders Report']);
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export default buildExcelReportBlob;
