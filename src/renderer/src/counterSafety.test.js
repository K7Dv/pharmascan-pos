import { describe, it, expect } from 'vitest';
import {
  doesScanMatchProduct,
  getDaysUntil,
  isProductAllExpired,
  isScannedBatchNew,
  isScannedBoxExpired,
  reconcileBasketWithState,
} from './utils/helpers.js';

const NOW = new Date('2026-12-27T12:00:00');

describe('counterSafety helpers', () => {
  describe('getDaysUntil non-mutation', () => {
    it('does not mutate the caller-supplied nowDate instance', () => {
      const original = new Date('2026-12-27T15:30:45.123');
      const snapshot = original.getTime();
      expect(getDaysUntil('2026-12-28', original)).toBe(1);
      expect(original.getTime()).toBe(snapshot);
    });
  });

  describe('doesScanMatchProduct', () => {
    const product = {
      id: 'p-4',
      code: '6130001000452',
      altCodes: ['06130001000452'],
    };

    it('matches primary code, gtin, and altCodes case-insensitively', () => {
      expect(doesScanMatchProduct({ lookupCode: '6130001000452' }, product)).toBe(true);
      expect(doesScanMatchProduct({ gtin: '06130001000452' }, product)).toBe(true);
      expect(doesScanMatchProduct({ lookupCode: 'other', altCodes: ['6130001000452'] }, product)).toBe(true);
      expect(
        doesScanMatchProduct({ lookupCode: 'qr-abc-123' }, { id: 'p-q', code: 'QR-ABC-123', altCodes: [] })
      ).toBe(true);
    });

    it('returns false for non-matching or missing inputs', () => {
      expect(doesScanMatchProduct({ lookupCode: '9999999999999', altCodes: [] }, product)).toBe(false);
      expect(doesScanMatchProduct(null, product)).toBe(false);
      expect(doesScanMatchProduct({ lookupCode: '6130001000452' }, null)).toBe(false);
    });
  });

  describe('isScannedBoxExpired', () => {
    it('flags past dates as expired and allows today, future, or empty expiry', () => {
      expect(isScannedBoxExpired({ expiry: '2026-11-15' }, NOW)).toBe(true);
      expect(isScannedBoxExpired({ expiry: '2026-12-27' }, NOW)).toBe(false);
      expect(isScannedBoxExpired({ expiry: '2027-06-01' }, NOW)).toBe(false);
      expect(isScannedBoxExpired({ expiry: '' }, NOW)).toBe(false);
      expect(isScannedBoxExpired(null, NOW)).toBe(false);
    });
  });

  describe('isProductAllExpired', () => {
    it('returns true only when active batches exist and every active batch is expired', () => {
      expect(
        isProductAllExpired(
          'p-exp',
          [
            { id: 'b1', productId: 'p-exp', expiry: '2026-11-01', qty: 2 },
            { id: 'b2', productId: 'p-exp', expiry: '2026-12-01', qty: 3 },
          ],
          NOW
        )
      ).toBe(true);

      // One expired + one fresh -> NOT all expired
      expect(
        isProductAllExpired(
          'p-mix',
          [
            { id: 'b1', productId: 'p-mix', expiry: '2026-11-01', qty: 2 },
            { id: 'b2', productId: 'p-mix', expiry: '2027-05-01', qty: 3 },
          ],
          NOW
        )
      ).toBe(false);

      // Batch missing expiry -> NOT all expired
      expect(
        isProductAllExpired(
          'p-noexp',
          [
            { id: 'b1', productId: 'p-noexp', expiry: '2026-11-01', qty: 2 },
            { id: 'b2', productId: 'p-noexp', expiry: '', qty: 3 },
          ],
          NOW
        )
      ).toBe(false);

      // Unbatched or zero-qty batches -> NOT all expired
      expect(isProductAllExpired('p-empty', [], NOW)).toBe(false);
      expect(
        isProductAllExpired('p-zero', [{ id: 'b1', productId: 'p-zero', expiry: '2026-01-01', qty: 0 }], NOW)
      ).toBe(false);
    });
  });

  describe('isScannedBatchNew', () => {
    const batches = [
      { id: 'b1', productId: 'p-1', lot: 'AUG-26A', expiry: '2027-09-30', qty: 10 },
      { id: 'b2', productId: 'p-1', lot: '', expiry: '2028-01-15', qty: 5 },
    ];

    it('detects new vs existing lot numbers ignoring case and whitespace', () => {
      expect(isScannedBatchNew('p-1', { lot: 'AUG-27B', expiry: '2028-05-01' }, batches)).toBe(true);
      expect(isScannedBatchNew('p-1', { lot: ' aug-26a ', expiry: '2029-01-01' }, batches)).toBe(false);
    });

    it('handles expiry-only scans and empty scans', () => {
      expect(isScannedBatchNew('p-1', { lot: '', expiry: '2028-06-30' }, batches)).toBe(true);
      expect(isScannedBatchNew('p-1', { lot: '', expiry: '2028-01-15' }, batches)).toBe(false);
      expect(isScannedBatchNew('p-1', { lot: '', expiry: '' }, batches)).toBe(false);
      expect(isScannedBatchNew('', { lot: 'NEW-1', expiry: '2028-01-01' }, batches)).toBe(false);
    });
  });

  describe('reconcileBasketWithState', () => {
    const products = [
      { id: 'p-price', code: 'C1', name: 'Renamed Med', providerPrice: 100, customPrice: 150, stock: 10 },
      { id: 'p-zero', code: 'C2', name: 'Empty Med', providerPrice: 200, customPrice: null, stock: 0 },
      { id: 'p-exp', code: 'C3', name: 'Expired Med', providerPrice: 300, customPrice: null, stock: 4 },
      { id: 'p-clamp', code: 'C4', name: 'Limited Med', providerPrice: 400, customPrice: null, stock: 2 },
    ];
    const batches = [
      { id: 'b-exp', productId: 'p-exp', lot: 'OLD', expiry: '2026-10-01', qty: 4 },
      { id: 'b-clamp', productId: 'p-clamp', lot: 'LIM', expiry: '2028-01-01', qty: 2 },
    ];

    it('updates stale price and name after product edits', () => {
      const basket = [{ productId: 'p-price', code: 'OLD', name: 'Old Med', unitPrice: 100, qty: 2 }];
      const res = reconcileBasketWithState(basket, products, batches, NOW);
      expect(res.changed).toBe(true);
      expect(res.removedNames).toEqual([]);
      expect(res.adjustedNames).toEqual([]);
      expect(res.nextBasket).toEqual([
        { productId: 'p-price', code: 'C1', name: 'Renamed Med', unitPrice: 150, qty: 2 },
      ]);
    });

    it('removes deleted, zero-stock, and all-expired products and clamps excessive qty', () => {
      const basket = [
        { productId: 'p-del', code: 'DX', name: 'Deleted Med', unitPrice: 50, qty: 1 },
        { productId: 'p-zero', code: 'C2', name: 'Empty Med', unitPrice: 200, qty: 1 },
        { productId: 'p-exp', code: 'C3', name: 'Expired Med', unitPrice: 300, qty: 1 },
        { productId: 'p-clamp', code: 'C4', name: 'Limited Med', unitPrice: 400, qty: 5 },
      ];
      const res = reconcileBasketWithState(basket, products, batches, NOW);
      expect(res.changed).toBe(true);
      expect(res.removedNames).toEqual(['Deleted Med', 'Empty Med', 'Expired Med']);
      expect(res.adjustedNames).toEqual(['Limited Med']);
      expect(res.nextBasket).toEqual([
        { productId: 'p-clamp', code: 'C4', name: 'Limited Med', unitPrice: 400, qty: 2 },
      ]);
    });

    it('returns the exact same basket reference when already synchronized', () => {
      const basket = [{ productId: 'p-price', code: 'C1', name: 'Renamed Med', unitPrice: 150, qty: 2 }];
      const res = reconcileBasketWithState(basket, products, batches, NOW);
      expect(res.changed).toBe(false);
      expect(res.nextBasket).toBe(basket);
    });
  });
});
