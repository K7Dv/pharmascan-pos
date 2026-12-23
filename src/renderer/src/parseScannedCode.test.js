import { describe, it, expect } from 'vitest';
import { parseScannedCode } from './App.jsx';

describe('parseScannedCode', () => {
  describe('GS1 DataMatrix', () => {
    it('parses parenthesized GS1 DataMatrix with GTIN, expiry, lot, and serial', () => {
      const result = parseScannedCode('(01)03400930000124(17)270930(10)AUG-26A(21)SN884210');

      expect(result.format).toBe('GS1 DataMatrix');
      expect(result.lookupCode).toBe('03400930000124');
      expect(result.gtin).toBe('03400930000124');
      expect(result.altCodes).toEqual(['3400930000124']);
      expect(result.expiry).toBe('2027-09-30');
      expect(result.lot).toBe('AUG-26A');
      expect(result.serial).toBe('SN884210');
      expect(result.prefill).toBeNull();
    });

    it('strips ]d2 AIM symbology prefix from parenthesized GS1 DataMatrix', () => {
      const result = parseScannedCode(']d2(01)03400930000230(17)270125(10)DLP-25C(21)SN204912');

      expect(result.format).toBe('GS1 DataMatrix');
      expect(result.lookupCode).toBe('03400930000230');
      expect(result.altCodes).toEqual(['3400930000230']);
      expect(result.expiry).toBe('2027-01-25');
      expect(result.lot).toBe('DLP-25C');
      expect(result.serial).toBe('SN204912');
    });

    it('parses unparenthesized raw GS1 with actual GS (\\x1D) separator', () => {
      const result = parseScannedCode(']d201034009300001241727093010AUG-26A\x1D21SN884210');

      expect(result.format).toBe('GS1 DataMatrix');
      expect(result.lookupCode).toBe('03400930000124');
      expect(result.altCodes).toEqual(['3400930000124']);
      expect(result.expiry).toBe('2027-09-30');
      expect(result.lot).toBe('AUG-26A');
      expect(result.serial).toBe('SN884210');
    });

    it('parses unparenthesized raw GS1 with literal <GS> and \\x1D tokens and reordered AIs', () => {
      const withTag = parseScannedCode('010340093000034610LNT-26B<GS>1727113021SN991044');
      expect(withTag.format).toBe('GS1 DataMatrix');
      expect(withTag.gtin).toBe('03400930000346');
      expect(withTag.lot).toBe('LNT-26B');
      expect(withTag.expiry).toBe('2027-11-30');
      expect(withTag.serial).toBe('SN991044');

      const withEscaped = parseScannedCode('01034009300001241727093010AUG-26A\\x1D21SN884210');
      expect(withEscaped.format).toBe('GS1 DataMatrix');
      expect(withEscaped.lot).toBe('AUG-26A');
      expect(withEscaped.serial).toBe('SN884210');
    });
  });

  describe('DD=00 expiry handling', () => {
    it('resolves DD=00 to the last day of a non-leap February (28 days)', () => {
      const result = parseScannedCode('(01)03400930000124(17)270200(10)FEB27');
      expect(result.expiry).toBe('2027-02-28');
    });

    it('resolves DD=00 to the last day of a leap-year February (29 days)', () => {
      const result = parseScannedCode('(01)03400930000124(17)280200(10)FEB28');
      expect(result.expiry).toBe('2028-02-29');
    });

    it('resolves DD=00 to 30th for 30-day months and 31st for 31-day months', () => {
      expect(parseScannedCode('(01)03400930000124(17)270400(10)APR27').expiry).toBe('2027-04-30');
      expect(parseScannedCode('(01)03400930000124(17)271200(10)DEC27').expiry).toBe('2027-12-31');
    });

    it('returns empty expiry for invalid month or out-of-range day', () => {
      expect(parseScannedCode('(01)03400930000124(17)271301(10)BADM1').expiry).toBe('');
      expect(parseScannedCode('(01)03400930000124(17)270001(10)BADM2').expiry).toBe('');
      expect(parseScannedCode('(01)03400930000124(17)270230(10)BADD').expiry).toBe('');
    });
  });

  describe('EAN-13 barcodes', () => {
    it('parses a standard 13-digit EAN-13 barcode and builds zero-padded GTIN-14 altCode', () => {
      const result = parseScannedCode('3401395376706');

      expect(result.format).toBe('EAN-13');
      expect(result.lookupCode).toBe('3401395376706');
      expect(result.gtin).toBe('03401395376706');
      expect(result.altCodes).toEqual(['03401395376706']);
      expect(result.lot).toBe('');
      expect(result.expiry).toBe('');
      expect(result.serial).toBe('');
      expect(result.prefill).toBeNull();
    });

    it('strips ]E0 AIM prefix from EAN-13 scans', () => {
      const result = parseScannedCode(']E06130001000452');

      expect(result.format).toBe('EAN-13');
      expect(result.lookupCode).toBe('6130001000452');
      expect(result.gtin).toBe('06130001000452');
      expect(result.altCodes).toEqual(['06130001000452']);
    });
  });

  describe('JSON QR codes', () => {
    it('parses a full JSON QR payload with array tags and prefill metadata', () => {
      const payload = JSON.stringify({
        code: 'QR-DERMA-77',
        name: 'Cicaplast Levres 7.5ml',
        price: 890,
        tags: ['Parapharmacy', 'Skincare'],
        brand: 'La Roche-Posay · Repair Balm',
        stock: 12,
        lot: 'LRP-26Q',
        expiry: '2028-06-30',
        serial: 'QR001',
        notes: 'Apply as needed.',
      });

      const result = parseScannedCode(payload);

      expect(result.format).toBe('QR Code');
      expect(result.lookupCode).toBe('QR-DERMA-77');
      expect(result.altCodes).toEqual([]);
      expect(result.lot).toBe('LRP-26Q');
      expect(result.expiry).toBe('2028-06-30');
      expect(result.serial).toBe('QR001');
      expect(result.prefill).toEqual({
        name: 'Cicaplast Levres 7.5ml',
        price: '890',
        brand: 'La Roche-Posay · Repair Balm',
        tags: 'Parapharmacy, Skincare',
        stock: '12',
        notes: 'Apply as needed.',
      });
    });

    it('supports string tags and derives 13-digit altCode from 14-digit leading-zero gtin', () => {
      const payload = JSON.stringify({
        gtin: '03400930000124',
        name: 'Augmentin 1g',
        tags: 'Prescription, Antibiotic',
      });

      const result = parseScannedCode(payload);

      expect(result.format).toBe('QR Code');
      expect(result.lookupCode).toBe('03400930000124');
      expect(result.gtin).toBe('03400930000124');
      expect(result.altCodes).toEqual(['3400930000124']);
      expect(result.prefill?.tags).toBe('Prescription, Antibiotic');
      expect(result.prefill?.stock).toBe('1');
    });

    it('falls back safely when JSON QR content is malformed', () => {
      const result = parseScannedCode('{not-valid-json}');

      expect(result.format).toBe('QR Code');
      expect(result.lookupCode).toBe('{not-valid-json}');
      expect(result.prefill).toBeNull();
    });
  });

  describe('boundary cases', () => {
    it('handles empty and whitespace-only input', () => {
      expect(parseScannedCode('')).toMatchObject({ format: 'Unknown', lookupCode: '', altCodes: [] });
      expect(parseScannedCode('   ')).toMatchObject({ format: 'Unknown', lookupCode: '', altCodes: [] });
    });

    it('detects EAN-8, UPC-A, and plain alphanumeric codes', () => {
      expect(parseScannedCode('12345670')).toMatchObject({ format: 'EAN-8', lookupCode: '12345670' });
      expect(parseScannedCode('036000291452')).toMatchObject({
        format: 'UPC-A',
        lookupCode: '036000291452',
        altCodes: ['0036000291452', '00036000291452'],
        gtin: '00036000291452',
      });
      expect(parseScannedCode('PHARMA-PED-009')).toMatchObject({
        format: 'QR Code',
        lookupCode: 'PHARMA-PED-009',
      });
      expect(parseScannedCode('123456')).toMatchObject({
        format: 'Code 128',
        lookupCode: '123456',
      });
    });
  });
});
