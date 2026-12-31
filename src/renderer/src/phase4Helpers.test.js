import { describe, it, expect } from 'vitest';
import {
  buildReportCsv,
  findInStockGenerics,
  formatBytes,
  getLocalDateStamp,
  getSellableStock,
  reconcileBasketWithState,
} from './utils/helpers.js';

describe('getLocalDateStamp', () => {
  it('formats single-digit month and day with leading zeros using local calendar time', () => {
    // Late evening local time that may shift to the next day in UTC for negative offsets
    // or early morning shift to previous day in UTC for positive offsets
    expect(getLocalDateStamp(new Date(2026, 0, 5, 23, 55, 0, 0))).toBe('2026-01-05');
    expect(getLocalDateStamp(new Date(2026, 0, 5, 0, 5, 0, 0))).toBe('2026-01-05');
  });

  it('formats year-end and leap-day dates accurately', () => {
    expect(getLocalDateStamp(new Date(2026, 11, 31, 0, 5, 0, 0))).toBe('2026-12-31');
    expect(getLocalDateStamp(new Date(2026, 11, 31, 23, 59, 59, 999))).toBe('2026-12-31');
    expect(getLocalDateStamp(new Date(2024, 1, 29, 12, 0, 0, 0))).toBe('2024-02-29');
  });
});

describe('formatBytes', () => {
  it('formats byte, KB, and MB sizes accurately', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});

describe('buildReportCsv', () => {
  it('produces BOM-prefixed CSV with raw numeric columns, escaped text, statuses, and TOTAL row', () => {
    const csv = buildReportCsv(
      {
        products: [
          {
            name: 'Amoxicillin, "Special"\nBox',
            code: '6130001',
            isDeleted: false,
            qtyBought: 10,
            avgBuyPrice: 120.5,
            totalBought: 1205,
            qtySold: 4,
            avgSellPrice: 180,
            totalSold: 720,
            net: -485,
          },
          {
            name: 'Old Med',
            code: '999',
            isDeleted: true,
            qtyBought: 0,
            avgBuyPrice: 0,
            totalBought: 0,
            qtySold: 2,
            avgSellPrice: 50.25,
            totalSold: 100.5,
            net: 100.5,
          },
        ],
        summary: {
          totalPurchasesUnits: 10,
          totalPurchasesCost: 1205,
          totalSalesUnits: 6,
          totalSalesRevenue: 820.5,
          netBalance: -384.5,
        },
      },
      'DA'
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(
      '"Produit","Code","Statut","Qté Achetée","Prix Achat Moy.(DA)","Total Achats(DA)","Qté Vendue","Prix Vente Moy.(DA)","Total Ventes(DA)","Net(DA)"'
    );
    expect(csv).toContain(
      '"Amoxicillin, ""Special""\nBox","6130001","Actif",10,120.50,1205.00,4,180.00,720.00,-485.00'
    );
    expect(csv).toContain(
      '"Old Med","999","Supprimé",0,0.00,0.00,2,50.25,100.50,100.50'
    );
    expect(csv).toContain(
      '"TOTAL","","",10,,1205.00,6,,820.50,-384.50'
    );
  });
});

describe('findInStockGenerics', () => {
  const NOW = new Date('2026-12-27T12:00:00');
  const allProducts = [
    { id: 'p-self', name: 'Doliprane 1000', dci: 'Paracetamol', providerPrice: 200, customPrice: null, stock: 0 },
    { id: 'p-high', name: 'Efferalgan 1000', dci: ' paracetamol ', providerPrice: 300, customPrice: 260, stock: 5 },
    { id: 'p-low-b', name: 'Zetamol 1000', dci: 'PARACETAMOL', providerPrice: 180, customPrice: null, stock: 4 },
    { id: 'p-low-a', name: 'Amol 1000', dci: 'paracetamol', providerPrice: 250, customPrice: 180, stock: 3 },
    { id: 'p-oos', name: 'EmptyMol', dci: 'Paracetamol', providerPrice: 100, customPrice: null, stock: 0 },
    { id: 'p-exp', name: 'ExpiredMol', dci: 'Paracetamol', providerPrice: 90, customPrice: null, stock: 6 },
    { id: 'p-mix', name: 'MixedMol', dci: 'Paracetamol', providerPrice: 210, customPrice: null, stock: 5 },
    { id: 'p-other', name: 'Augmentin', dci: 'Amoxicillin', providerPrice: 1120, customPrice: null, stock: 10 },
  ];
  const allBatches = [
    { id: 'b-exp', productId: 'p-exp', lot: 'OLD', expiry: '2026-11-01', qty: 6 },
    { id: 'b-mix-1', productId: 'p-mix', lot: 'OLD', expiry: '2026-11-01', qty: 2 },
    { id: 'b-mix-2', productId: 'p-mix', lot: 'NEW', expiry: '2028-05-01', qty: 3 },
  ];

  it('matches case-insensitively with whitespace, excludes self/OOS/all-expired, and sorts by final price then name', () => {
    const result = findInStockGenerics(allProducts[0], allProducts, allBatches, NOW);
    expect(result.map((p) => p.id)).toEqual(['p-low-a', 'p-low-b', 'p-mix', 'p-high']);
  });

  it('returns [] when product or dci is missing/blank', () => {
    expect(findInStockGenerics({ id: 'p-blank', dci: '   ' }, allProducts, allBatches, NOW)).toEqual([]);
    expect(findInStockGenerics({ id: 'p-none' }, allProducts, allBatches, NOW)).toEqual([]);
    expect(findInStockGenerics(null, allProducts, allBatches, NOW)).toEqual([]);
  });
});

describe('getSellableStock and reconcileBasketWithState (non-expired FEFO parity)', () => {
  const NOW = new Date(2026, 11, 31, 12, 0, 0, 0);

  it('excludes expired batches, counts today-expiring batches, and handles unbatched stock', () => {
    const prodMix = { id: 'p-mix', name: 'Mix', stock: 7, providerPrice: 100 };
    const prodAllExp = { id: 'p-exp', name: 'Exp', stock: 4, providerPrice: 100 };
    const prodUnbatched = { id: 'p-unb', name: 'Unb', stock: 8, providerPrice: 100 };
    const batches = [
      { id: 'b-1', productId: 'p-mix', lot: 'OLD', expiry: '2026-12-30', qty: 2 },
      { id: 'b-2', productId: 'p-mix', lot: 'TODAY', expiry: '2026-12-31', qty: 5 },
      { id: 'b-3', productId: 'p-exp', lot: 'OLD2', expiry: '2026-10-01', qty: 4 },
    ];

    expect(getSellableStock(prodMix, batches, NOW)).toBe(5);
    expect(getSellableStock(prodAllExp, batches, NOW)).toBe(0);
    expect(getSellableStock(prodUnbatched, batches, NOW)).toBe(8);
    expect(getSellableStock(null, batches, NOW)).toBe(0);
  });

  it('caps a basket item on mixed stock down to sellable non-expired quantity', () => {
    const products = [{ id: 'p-mix', code: '6130001', name: 'Mix Med', providerPrice: 100, customPrice: null, stock: 7 }];
    const batches = [
      { id: 'b-old', productId: 'p-mix', lot: 'OLD', expiry: '2026-12-30', qty: 2 },
      { id: 'b-ok', productId: 'p-mix', lot: 'OK', expiry: '2027-06-01', qty: 5 },
    ];
    const basket = [{ productId: 'p-mix', code: '6130001', name: 'Mix Med', unitPrice: 100, qty: 7 }];
    const res = reconcileBasketWithState(basket, products, batches, NOW);
    expect(res.changed).toBe(true);
    expect(res.nextBasket[0].qty).toBe(5);
    expect(res.adjustedNames).toEqual(['Mix Med']);
  });
});
