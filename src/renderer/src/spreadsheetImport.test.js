import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  extractSpreadsheetCell,
  normalizeBarcodeValue,
  normalizeExcelDate,
  normalizeNumericValue,
  parseSpreadsheetBuffer,
} from './spreadsheetImport.js';

describe('spreadsheetImport (SheetJS)', () => {
  it('parses multi-sheet .xlsx buffers, defaults to first non-empty sheet, and preserves UTF-8 FR/AR', () => {
    const wb = XLSX.utils.book_new();

    // Leading empty sheet -> must be skipped by default
    const emptyWs = XLSX.utils.aoa_to_sheet([]);
    XLSX.utils.book_append_sheet(wb, emptyWs, 'Empty');

    // Sheet 1 with French/Arabic UTF-8, numeric barcode, and Excel date serial
    const ws1 = XLSX.utils.aoa_to_sheet([
      ['Code_Article', 'Designation', 'Prix_Gros', 'Date_Exp', 'Quantite'],
      [6130001000452, 'Amoxicilline 1g · أموكسيسيلين', 1120.5, 46752, 24],
      ['03400930000124', 'Doliprane 1000mg · دوليبران', '1 185,00', '31/12/2028', 10],
    ]);
    // Force Excel scientific format display string on numeric barcode cell to confirm cell.v wins
    ws1.A2.w = '6.13E+12';
    XLSX.utils.book_append_sheet(wb, ws1, 'Grossiste Alpha');

    // Sheet 2
    const ws2 = XLSX.utils.aoa_to_sheet([
      ['Code', 'Name', 'Price'],
      ['3401395376706', 'Bioderma Sensibio H2O', 2450],
    ]);
    XLSX.utils.book_append_sheet(wb, ws2, 'Parapharmacy');

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const parsedDefault = parseSpreadsheetBuffer(buf);
    expect(parsedDefault.sheetNames).toEqual(['Empty', 'Grossiste Alpha', 'Parapharmacy']);
    expect(parsedDefault.activeSheet).toBe('Grossiste Alpha');
    expect(parsedDefault.headers).toEqual(['Code_Article', 'Designation', 'Prix_Gros', 'Date_Exp', 'Quantite']);
    expect(parsedDefault.rows).toHaveLength(2);

    // Numeric barcode uses cell.v (no 6.13E+12 scientific notation)
    expect(extractSpreadsheetCell(parsedDefault.rawCells[0][0], 'code')).toBe('6130001000452');
    // Text barcode keeps leading zero
    expect(extractSpreadsheetCell(parsedDefault.rawCells[1][0], 'code')).toBe('03400930000124');
    // UTF-8 French + Arabic preserved intact
    expect(extractSpreadsheetCell(parsedDefault.rawCells[0][1], 'name')).toBe('Amoxicilline 1g · أموكسيسيلين');
    expect(extractSpreadsheetCell(parsedDefault.rawCells[1][1], 'name')).toBe('Doliprane 1000mg · دوليبران');
    // Excel date serial 46752 -> 2027-12-31
    expect(extractSpreadsheetCell(parsedDefault.rawCells[0][3], 'expiry')).toBe('2027-12-31');
    // French DD/MM/YYYY date normalized
    expect(extractSpreadsheetCell(parsedDefault.rawCells[1][3], 'expiry')).toBe('2028-12-31');
    // Formatted price parsed cleanly
    expect(normalizeNumericValue(extractSpreadsheetCell(parsedDefault.rawCells[1][2], 'price'))).toBe(1185);

    // Explicit sheet selection
    const parsedSecond = parseSpreadsheetBuffer(buf, 'Parapharmacy');
    expect(parsedSecond.activeSheet).toBe('Parapharmacy');
    expect(parsedSecond.rows).toHaveLength(1);
    expect(extractSpreadsheetCell(parsedSecond.rawCells[0][0], 'code')).toBe('3401395376706');
  });

  it('normalizes barcode cells and Excel dates safely across edge cases', () => {
    expect(normalizeBarcodeValue({ t: 'n', v: 3400930000124, w: '3.40E+12' })).toBe('3400930000124');
    expect(normalizeBarcodeValue({ t: 's', v: '03400930000124' })).toBe('03400930000124');
    expect(normalizeBarcodeValue({ t: 'n', v: 6130001000452, w: '6.13E+12' })).toBe('6130001000452');

    // Excel serial 46752 = 2027-12-31, 46812 = 2028-02-29 (leap year)
    expect(normalizeExcelDate(46752)).toBe('2027-12-31');
    expect(normalizeExcelDate('46752')).toBe('2027-12-31');
    expect(normalizeExcelDate('2028-02-29T00:00:00Z')).toBe('2028-02-29');
    expect(normalizeExcelDate('15/06/2029')).toBe('2029-06-15');
    expect(normalizeExcelDate('')).toBe('');

    expect(normalizeNumericValue('1,120.50')).toBe(1120.5);
    expect(normalizeNumericValue('1.120,50')).toBe(1120.5);
    expect(normalizeNumericValue('1 250,75')).toBe(1250.75);
  });
});
