import * as XLSX from 'xlsx';

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Normalize Excel serial numbers, Date instances, and common date strings to YYYY-MM-DD.
 */
export function normalizeExcelDate(value) {
  if (value === null || value === undefined || value === '') return '';

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }

  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 2958466) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y >= 1900 && parsed.m >= 1 && parsed.m <= 12 && parsed.d >= 1 && parsed.d <= 31) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
  }

  const s = String(value).trim();
  if (!s) return '';

  // Serial number passed as string (e.g. "46500")
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (Number.isFinite(serial) && serial > 0 && serial < 2958466) {
      const parsed = XLSX.SSF.parse_date_code(serial);
      if (parsed && parsed.y >= 1900 && parsed.m >= 1 && parsed.m <= 12 && parsed.d >= 1 && parsed.d <= 31) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    }
  }

  // ISO YYYY-MM-DD (with optional time suffix)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (French / Algerian convention)
  const dmyMatch = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmyMatch) {
    let day = Number(dmyMatch[1]);
    let month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month > 12 && day <= 12) {
      const tmp = day;
      day = month;
      month = tmp;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return s;
}

/**
 * Prevent scientific notation on numeric Excel barcode cells (e.g. 6.13E+12).
 * Reads raw cell.v when cell.t === 'n' instead of formatted cell.w.
 */
export function normalizeBarcodeValue(cell) {
  if (cell === null || cell === undefined) return '';

  if (typeof cell === 'object' && ('t' in cell || 'v' in cell || 'w' in cell)) {
    if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      if (Number.isInteger(cell.v)) {
        return BigInt(cell.v).toString();
      }
      return cell.v.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
    }
    if (cell.t === 's' && cell.v !== undefined) {
      return String(cell.v).trim();
    }
    return String(cell.w ?? cell.v ?? '').trim();
  }

  if (typeof cell === 'number' && Number.isFinite(cell)) {
    if (Number.isInteger(cell)) return BigInt(cell).toString();
    return cell.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
  }

  return String(cell).trim();
}

/**
 * Parse formatted numeric strings ("1 120,50", "1,120.50", "195") and raw numbers safely.
 */
export function normalizeNumericValue(value) {
  if (value === null || value === undefined || value === '') return NaN;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;

  let s = String(value).replace(/\u00A0|\s/g, '').trim();
  if (!s) return NaN;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  }

  const num = Number(s);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Extract a typed string value from a SheetJS cell object for preview or import.
 */
export function extractSpreadsheetCell(rawCell, fieldKey) {
  if (rawCell === null || rawCell === undefined) return '';
  if (fieldKey === 'code') return normalizeBarcodeValue(rawCell);
  if (fieldKey === 'expiry') {
    return normalizeExcelDate(rawCell.t === 'n' ? rawCell.v : (rawCell.w ?? rawCell.v ?? ''));
  }
  if (fieldKey === 'price' || fieldKey === 'stock') {
    return rawCell.t === 'n' ? String(rawCell.v) : String(rawCell.w ?? rawCell.v ?? '').trim();
  }
  return String(rawCell.t === 's' ? rawCell.v : (rawCell.w ?? rawCell.v ?? '')).trim();
}

function readSheetMatrix(worksheet) {
  if (!worksheet || !worksheet['!ref']) {
    return { headers: [], rows: [], rawCells: [] };
  }
  const range = XLSX.utils.decode_range(worksheet['!ref']);
  const matrix = [];
  const rawMatrix = [];

  for (let r = range.s.r; r <= range.e.r; r++) {
    const rowDisplay = [];
    const rowRaw = [];
    let hasValue = false;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = worksheet[addr] || null;
      const text = cell ? String(cell.t === 'n' && Number.isInteger(cell.v) && Math.abs(cell.v) >= 1e7 ? BigInt(cell.v).toString() : (cell.w ?? cell.v ?? '')).trim() : '';
      if (text !== '') hasValue = true;
      rowDisplay.push(text);
      rowRaw.push(cell);
    }
    if (hasValue) {
      matrix.push(rowDisplay);
      rawMatrix.push(rowRaw);
    }
  }

  if (matrix.length === 0) {
    return { headers: [], rows: [], rawCells: [] };
  }

  const headers = matrix[0].map((h, i) => h || `Column ${i + 1}`);
  return {
    headers,
    rows: matrix.slice(1),
    rawCells: rawMatrix.slice(1),
  };
}

/**
 * Parse an Excel (.xlsx / .xls) ArrayBuffer (or Uint8Array) via SheetJS.
 * Picks the first non-empty sheet when sheetName is omitted.
 */
export function parseSpreadsheetBuffer(buffer, preferredSheetName = '') {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', cellDates: false, raw: false });
  const sheetNames = Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];

  let activeSheet = '';
  if (preferredSheetName && sheetNames.includes(preferredSheetName)) {
    activeSheet = preferredSheetName;
  } else {
    activeSheet = sheetNames.find((name) => {
      const parsed = readSheetMatrix(workbook.Sheets[name]);
      return parsed.headers.length > 0;
    }) || sheetNames[0] || '';
  }

  const parsed = activeSheet ? readSheetMatrix(workbook.Sheets[activeSheet]) : { headers: [], rows: [], rawCells: [] };
  return {
    sheetNames,
    activeSheet,
    headers: parsed.headers,
    rows: parsed.rows,
    rawCells: parsed.rawCells,
    delimiter: null,
  };
}
