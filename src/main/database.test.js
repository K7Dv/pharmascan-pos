import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackup, listBackups, restoreFromBackup, validateBackupFile } from './backup.js';
import { createDatabaseController } from './database.js';

describe('node:sqlite database controller', () => {
  let tmpDir;
  let dbPath;
  let backupDir;
  let controller;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmascan-sqlite-test-'));
    dbPath = path.join(tmpDir, 'nested', 'pharmascan.db');
    backupDir = path.join(tmpDir, 'PharmaScan_Backups');
  });

  afterEach(() => {
    if (controller) {
      controller.close();
      controller = null;
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('creates required tables, indexes, WAL mode, and foreign keys', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    const db = controller.open();

    expect(fs.existsSync(dbPath)).toBe(true);

    const journalMode = db.prepare('PRAGMA journal_mode;').get().journal_mode;
    expect(String(journalMode).toLowerCase()).toBe('wal');

    const fkEnabled = db.prepare('PRAGMA foreign_keys;').get().foreign_keys;
    expect(Number(fkEnabled)).toBe(1);

    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table';").all().map((r) => r.name)
    );
    for (const required of [
      'products',
      'batches',
      'provider_mappings',
      'sales',
      'sale_items',
      'scan_history',
      'settings',
    ]) {
      expect(tables.has(required)).toBe(true);
    }

    const productCols = new Set(db.prepare('PRAGMA table_info(products);').all().map((c) => c.name));
    expect(productCols.has('dci')).toBe(true);
    expect(productCols.has('purchase_price')).toBe(true);
    expect(productCols.has('provider_price')).toBe(true);
    expect(productCols.has('custom_price')).toBe(true);

    const batchCols = new Set(db.prepare('PRAGMA table_info(batches);').all().map((c) => c.name));
    expect(batchCols.has('expiry_date')).toBe(true);

    const indexes = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index';").all().map((r) => r.name)
    );
    expect(indexes.has('idx_products_code')).toBe(true);
    expect(indexes.has('idx_products_dci')).toBe(true);
    expect(indexes.has('idx_batches_expiry_date')).toBe(true);
  });

  it('seeds demo data ONLY when !isPackaged and database is empty', () => {
    // Packaged production install stays clean
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();
    const packagedState = controller.getAllState();
    expect(packagedState.products).toEqual([]);
    expect(packagedState.batches).toEqual([]);
    expect(packagedState.isDemoData).toBe(false);
    controller.close();

    // Reopening in dev after packaged initialization must NOT inject demo data
    controller = createDatabaseController({ dbPath, isPackaged: false });
    controller.open();
    expect(controller.listProducts()).toEqual([]);
    controller.close();

    // Fresh dev DB seeds demo data
    const devDbPath = path.join(tmpDir, 'dev', 'pharmascan.db');
    controller = createDatabaseController({ dbPath: devDbPath, isPackaged: false });
    controller.open();
    const devState = controller.getAllState();
    expect(devState.products.length).toBeGreaterThan(0);
    expect(devState.batches.length).toBeGreaterThan(0);
    expect(devState.isDemoData).toBe(true);

    // Clearing all data stays empty after reopen
    controller.saveProducts([]);
    controller.saveBatches([]);
    controller.close();

    controller = createDatabaseController({ dbPath: devDbPath, isPackaged: false });
    controller.open();
    expect(controller.listProducts()).toEqual([]);
    expect(controller.listBatches()).toEqual([]);
  });

  it('upserts CSV/Excel rows without overwriting custom_price, manual tags, or notes', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.upsertProduct({
      id: 'p-existing',
      code: '03400930000230',
      altCodes: ['3400930000230'],
      format: 'GS1 DataMatrix',
      name: 'Doliprane 1000mg',
      dci: 'Paracetamol',
      brand: 'Sanofi',
      tags: ['Pharmacist Pick', 'Fast Mover'],
      purchasePrice: 120,
      providerPrice: 185,
      customPrice: 230,
      stock: 10,
      source: 'provider',
      notes: 'Keep behind main counter.',
    });

    controller.saveBatches([
      { id: 'b-existing', productId: 'p-existing', lot: 'DLP-OLD', expiry: '2027-01-25', serial: '', qty: 10 },
    ]);

    const result = controller.importProductsUpsert(
      [
        // Matches via 13-digit altCode; must preserve custom_price, tags, notes, and name when flag is false
        {
          code: '3400930000230',
          name: 'DOLIPRANE 1G PROVIDER RENAME',
          providerPrice: '199,50',
          purchasePrice: '140',
          dci: '',
          tags: 'Wholesale, OverwriteAttempt',
          lot: 'DLP-OLD', // Duplicate lot -> must NOT insert duplicate batch
          expiry: '2027-01-25',
          stock: 15,
        },
        // New product with dci + purchase_price + lot
        {
          code: '6130009998811',
          name: 'Omeprazole 20mg Caps',
          dci: 'Omeprazole',
          purchasePrice: 250,
          providerPrice: 380,
          brand: 'Biopharm',
          tags: 'Prescription, Gastric',
          lot: 'OMP-26Z',
          expiry: '2027-12-31',
          stock: 30,
        },
        // New batch for existing product
        {
          code: '03400930000230',
          name: 'Doliprane 1000mg',
          providerPrice: 205,
          lot: 'DLP-NEW',
          expiry: '2028-06-30',
          stock: 20,
        },
        // Invalid row -> skipped
        { code: '', name: 'Bad Row', providerPrice: 100 },
        { code: '12345', name: 'Bad Price', providerPrice: 'NaN' },
      ],
      { updateExistingNames: false }
    );

    expect(result.newCount).toBe(1);
    expect(result.updateCount).toBe(0);
    expect(result.customPreserved).toBe(2);
    expect(result.invalidCount).toBe(2);

    const existing = controller.listProducts().find((p) => p.id === 'p-existing');
    expect(existing.providerPrice).toBe(205);
    expect(existing.purchasePrice).toBe(140);
    expect(existing.customPrice).toBe(230);
    expect(existing.dci).toBe('Paracetamol');
    expect(existing.name).toBe('Doliprane 1000mg');
    expect(existing.tags).toEqual(['Pharmacist Pick', 'Fast Mover']);
    expect(existing.notes).toBe('Keep behind main counter.');

    const existingBatches = controller.listBatches().filter((b) => b.productId === 'p-existing');
    expect(existingBatches.map((b) => b.lot).sort()).toEqual(['DLP-NEW', 'DLP-OLD']);

    const added = controller.listProducts().find((p) => p.code === '6130009998811');
    expect(added).toBeDefined();
    expect(added.dci).toBe('Omeprazole');
    expect(added.purchasePrice).toBe(250);
    expect(added.providerPrice).toBe(380);
    expect(added.customPrice).toBeNull();
    expect(added.tags).toEqual(['Prescription', 'Gastric']);

    // Re-import with updateExistingNames: true updates name while still keeping customPrice & tags
    controller.importProductsUpsert(
      [{ code: '03400930000230', name: 'Doliprane 1000mg Tabs', providerPrice: 210, tags: 'Ignored' }],
      { updateExistingNames: true }
    );
    const renamed = controller.listProducts().find((p) => p.id === 'p-existing');
    expect(renamed.name).toBe('Doliprane 1000mg Tabs');
    expect(renamed.customPrice).toBe(230);
    expect(renamed.tags).toEqual(['Pharmacist Pick', 'Fast Mover']);
  });

  it('preserves batches on product update and cascades/nulls cleanly on delete', () => {
    controller = createDatabaseController({ dbPath, isPackaged: false });
    controller.open();

    const products = controller.listProducts();
    const updated = products.map((p) => (p.id === 'p-1' ? { ...p, name: 'Augmentin Renamed' } : p));
    controller.saveProducts(updated);
    expect(controller.listBatches().filter((b) => b.productId === 'p-1')).toHaveLength(2);

    const saleRes = controller.completeSale({
      items: [{ productId: 'p-1', code: '03400930000124', name: 'Augmentin Renamed', qty: 2, unitPrice: 1120 }],
    });
    expect(saleRes.ok).toBe(true);
    expect(controller.createSale).toBeUndefined();
    expect(controller.listProducts().find((p) => p.id === 'p-1').stock).toBe(26);
    expect(controller.listBatches().find((b) => b.id === 'b-1').qty).toBe(16);

    controller.recordScanHistory({
      id: 'sh-1',
      productId: 'p-1',
      name: 'Augmentin Renamed',
      code: '03400930000124',
      format: 'GS1 DataMatrix',
      price: 1120,
      timestamp: '14:00',
    });

    const delRes = controller.deleteProductAtomic('p-1');
    expect(delRes.ok).toBe(true);
    expect(delRes.deleted).toBe(true);
    expect(controller.listBatches().filter((b) => b.productId === 'p-1')).toHaveLength(0);
    expect(controller.listSales()[0].items[0].productId).toBeNull();
    expect(controller.listScanHistory().filter((h) => h.id === 'sh-1')).toHaveLength(0);
    expect(controller.listScanHistory().some((h) => h.format === 'Sale')).toBe(true);
  });

  it('creates valid backups via sqlite.backup(), keeps latest 30, and restores cleanly', async () => {
    controller = createDatabaseController({ dbPath, isPackaged: false });
    controller.open();

    // Create 32 sequential backups and verify retention keeps latest 30
    for (let i = 0; i < 32; i++) {
      const fakeDate = new Date(2026, 0, 1 + i, 12, 0, 0);
      await createBackup(controller.getDb(), backupDir, {
        prefix: 'pharmascan',
        date: fakeDate,
        includeTime: false,
        maxKeep: 30,
      });
    }
    const backups = listBackups(backupDir);
    expect(backups).toHaveLength(30);

    const latestBackup = backups[0];
    expect(validateBackupFile(latestBackup.filePath)).toBe(true);

    // Mutate live DB after backup
    controller.upsertProduct({
      id: 'p-after-backup',
      code: '9999999999999',
      name: 'Should Vanish After Restore',
      providerPrice: 500,
      stock: 5,
    });
    expect(controller.listProducts().some((p) => p.id === 'p-after-backup')).toBe(true);

    // Restore from backup taken before p-after-backup existed
    const restored = await restoreFromBackup({
      sourcePath: latestBackup.filePath,
      dbPath,
      backupDir,
      getDb: () => controller.getDb(),
      closeDb: () => controller.close(),
      reopenDb: () => controller.open(),
      getAllState: () => controller.getAllState(),
      maxKeep: 30,
    });

    expect(restored.ok).toBe(true);
    expect(restored.safetyBackup).toMatch(/^pharmascan-pre-restore-/);
    expect(restored.state.products.some((p) => p.id === 'p-after-backup')).toBe(false);
    expect(restored.state.products.length).toBeGreaterThan(0);

    // Invalid file fails integrity check without touching live DB
    const badFile = path.join(tmpDir, 'corrupt.db');
    fs.writeFileSync(badFile, 'not a sqlite database');
    expect(() => validateBackupFile(badFile)).toThrow();
  });

  it('migrates legacy sales table and enforces strict FEFO, deletion, validation, and money math in completeSale', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const legacyDbPath = path.join(tmpDir, 'legacy', 'pharmascan.db');
    fs.mkdirSync(path.dirname(legacyDbPath), { recursive: true });
    const legacyDb = new DatabaseSync(legacyDbPath);
    legacyDb.exec(`
      CREATE TABLE sales (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        total REAL NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        note TEXT NOT NULL DEFAULT ''
      );
    `);
    legacyDb.close();

    controller = createDatabaseController({ dbPath: legacyDbPath, isPackaged: true });
    const db = controller.open();
    const saleCols = new Set(db.prepare('PRAGMA table_info(sales);').all().map((c) => c.name));
    expect(saleCols.has('cash_given')).toBe(true);
    expect(saleCols.has('change_due')).toBe(true);

    // Seed product with 3 batches: empty expiry (last), 2028-02 (second), 2027-01 (first)
    controller.upsertProduct({ id: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', providerPrice: 100.1, stock: 10 });
    controller.saveBatches([
      { id: 'b-null', productId: 'p-fefo', lot: 'NO-EXP', expiry: '', qty: 5 },
      { id: 'b-late', productId: 'p-fefo', lot: 'LATE', expiry: '2028-02-28', qty: 3 },
      { id: 'b-early', productId: 'p-fefo', lot: 'EARLY', expiry: '2027-01-31', qty: 2 },
    ]);

    // Zero-stock unbatched product + stocked unbatched product
    controller.upsertProduct({ id: 'p-zero', code: '6130001112223', name: 'Zero Item', providerPrice: 50, stock: 0 });
    controller.upsertProduct({ id: 'p-unbatched', code: '6130001112224', name: 'Unbatched Item', providerPrice: 50.2, stock: 4 });

    // Validation errors roll back cleanly and return structured objects
    const invalidQty = controller.completeSale({
      items: [{ productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100, qty: 1.5 }],
    });
    expect(invalidQty.ok).toBe(false);
    expect(invalidQty.errorCode).toBe('INVALID_QTY');

    const missingProd = controller.completeSale({
      items: [{ productId: 'p-missing', code: '0', name: 'Ghost', unitPrice: 10, qty: 1 }],
    });
    expect(missingProd.ok).toBe(false);
    expect(missingProd.errorCode).toBe('PRODUCT_NOT_FOUND');

    const outOfStock = controller.completeSale({
      items: [{ productId: 'p-zero', code: '6130001112223', name: 'Zero Item', unitPrice: 50, qty: 2 }],
    });
    expect(outOfStock.ok).toBe(false);
    expect(outOfStock.errorCode).toBe('OUT_OF_STOCK');
    expect(outOfStock.details).toMatchObject({ productId: 'p-zero', available: 0, requested: 2 });

    // Duplicate lines aggregated beyond available stock (6 + 5 = 11 > 10)
    const insufStock = controller.completeSale({
      items: [
        { productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 6 },
        { productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 5 },
      ],
    });
    expect(insufStock.ok).toBe(false);
    expect(insufStock.errorCode).toBe('INSUFFICIENT_STOCK');
    expect(insufStock.details).toMatchObject({ productId: 'p-fefo', available: 10, requested: 11 });

    // Insufficient cash check
    const insufCash = controller.completeSale({
      items: [{ productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 2 }],
      cashGiven: 100,
    });
    expect(insufCash.ok).toBe(false);
    expect(insufCash.errorCode).toBe('INSUFFICIENT_CASH');
    expect(insufCash.details).toMatchObject({ total: 200.2, cashGiven: 100, remaining: 100.2 });

    // Confirm none of the failed sales mutated stock, batches, or sales table
    expect(controller.listSales()).toHaveLength(0);
    expect(controller.listProducts().find((p) => p.id === 'p-fefo').stock).toBe(10);

    // Valid sale with duplicate p-fefo lines (2 + 2 = 4) + stocked unbatched item (2) + exact float math
    const res = controller.completeSale({
      items: [
        { productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 2 },
        { productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 2 },
        { productId: 'p-unbatched', code: '6130001112224', name: 'Unbatched Item', unitPrice: 50.2, qty: 2 },
      ],
      totalAmount: 99999, // Backend ignores client totalAmount
      cashGiven: 1000,
    });

    expect(res.ok).toBe(true);
    expect(res.sale.total).toBe(500.8); // 400.4 + 100.4
    expect(res.sale.cashGiven).toBe(1000);
    expect(res.sale.changeDue).toBe(499.2);
    expect(res.sale.items).toHaveLength(3);
    // Multi-batch consumption sets batch_id = null; unbatched sets batch_id = null
    expect(res.sale.items[0].batchId).toBeNull();
    expect(res.sale.items[2].batchId).toBeNull();

    // b-early (qty 2) MUST be permanently DELETED; b-late reduced 3 -> 1; b-null untouched at 5
    const batchesAfter = Object.fromEntries(controller.listBatches().map((b) => [b.id, b.qty]));
    expect(batchesAfter['b-early']).toBeUndefined();
    expect(batchesAfter['b-late']).toBe(1);
    expect(batchesAfter['b-null']).toBe(5);
    expect(controller.listProducts().find((p) => p.id === 'p-fefo').stock).toBe(6);
    expect(controller.listProducts().find((p) => p.id === 'p-unbatched').stock).toBe(2);

    // Sale logged in scan_history (format stays 'Sale' internally, label is French)
    const history = controller.listScanHistory();
    expect(history[0].format).toBe('Sale');
    expect(history[0].name).toBe('Vente (6 articles)');
    expect(history[0].price).toBe(500.8);

    // Partial consumption of single surviving batch (qty 1? take 1 from b-late -> depleted & deleted -> batch_id = null)
    const depleteLate = controller.completeSale({
      items: [{ productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 1 }],
    });
    expect(depleteLate.ok).toBe(true);
    expect(depleteLate.sale.cashGiven).toBeNull();
    expect(depleteLate.sale.changeDue).toBeNull();
    expect(depleteLate.sale.items[0].batchId).toBeNull();
    expect(controller.listBatches().find((b) => b.id === 'b-late')).toBeUndefined();

    // Partial consumption of single surviving batch (b-null: 5 -> 3) preserves batch_id = 'b-null'
    const partialNull = controller.completeSale({
      items: [{ productId: 'p-fefo', code: '3400930000999', name: 'FEFO Drug', unitPrice: 100.1, qty: 2 }],
    });
    expect(partialNull.ok).toBe(true);
    expect(partialNull.sale.items[0].batchId).toBe('b-null');
    expect(controller.listBatches().find((b) => b.id === 'b-null').qty).toBe(3);
    expect(controller.listProducts().find((p) => p.id === 'p-fefo').stock).toBe(3);

    expect(controller.listSales(1)).toHaveLength(1);
    expect(controller.listSales(10)).toHaveLength(3);
  });

  it('handles multi-batch FEFO partial depletion, exact deletion, and preserves historical sale_items', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.upsertProduct({
      id: 'p-ab',
      code: '3400930001001',
      name: 'AB Drug',
      providerPrice: 100,
      stock: 10,
      batches: [
        { id: 'b-a', lot: 'LOT-A', expiry: '2027-01-15', qty: 4 },
        { id: 'b-b', lot: 'LOT-B', expiry: '2027-08-20', qty: 6 },
      ],
    });

    // Partial depletion: sell 3 -> Batch A becomes 1, Batch B stays 6, stock === 7
    const partial = controller.completeSale({
      items: [{ productId: 'p-ab', code: '3400930001001', name: 'AB Drug', unitPrice: 100, qty: 3 }],
    });
    expect(partial.ok).toBe(true);
    expect(partial.state.batches.find((b) => b.id === 'b-a').qty).toBe(1);
    expect(partial.state.batches.find((b) => b.id === 'b-b').qty).toBe(6);
    expect(partial.state.products.find((p) => p.id === 'p-ab').stock).toBe(7);
    expect(partial.sale.items[0].batchId).toBe('b-a');

    // Exact depletion: sell 1 more -> Batch A deleted permanently, sale_items preserved, Batch B === 6, stock === 6
    const exact = controller.completeSale({
      items: [{ productId: 'p-ab', code: '3400930001001', name: 'AB Drug', unitPrice: 100, qty: 1 }],
    });
    expect(exact.ok).toBe(true);
    expect(controller.listBatches().find((b) => b.id === 'b-a')).toBeUndefined();
    expect(exact.state.batches.find((b) => b.id === 'b-a')).toBeUndefined();
    expect(exact.state.batches.find((b) => b.id === 'b-b').qty).toBe(6);
    expect(exact.state.products.find((p) => p.id === 'p-ab').stock).toBe(6);

    // Historical sale_items rows remain intact (2 sales total)
    const allSales = controller.listSales();
    expect(allSales).toHaveLength(2);
    expect(allSales[0].items).toHaveLength(1);
    expect(allSales[1].items).toHaveLength(1);
  });

  it('handles cross-batch FEFO spanning (4 + 6 = 10, sell 7) and full depletion to zero', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.upsertProduct({
      id: 'p-span',
      code: '3400930001002',
      name: 'Span Drug',
      providerPrice: 150,
      stock: 10,
      batches: [
        { id: 'b-sa', lot: 'SPAN-A', expiry: '2027-01-15', qty: 4 },
        { id: 'b-sb', lot: 'SPAN-B', expiry: '2027-08-20', qty: 6 },
      ],
    });

    // Sell 7 -> Batch A deleted, Batch B becomes 3, stock === 3
    const spanRes = controller.completeSale({
      items: [{ productId: 'p-span', code: '3400930001002', name: 'Span Drug', unitPrice: 150, qty: 7 }],
    });
    expect(spanRes.ok).toBe(true);
    expect(controller.listBatches().find((b) => b.id === 'b-sa')).toBeUndefined();
    expect(spanRes.state.batches.find((b) => b.id === 'b-sb').qty).toBe(3);
    expect(spanRes.state.products.find((p) => p.id === 'p-span').stock).toBe(3);

    // Sell remaining 3 -> Batch B deleted, 0 batches for product, stock === 0
    const zeroRes = controller.completeSale({
      items: [{ productId: 'p-span', code: '3400930001002', name: 'Span Drug', unitPrice: 150, qty: 3 }],
    });
    expect(zeroRes.ok).toBe(true);
    expect(zeroRes.state.batches.filter((b) => b.productId === 'p-span')).toHaveLength(0);
    expect(controller.listBatches().filter((b) => b.productId === 'p-span')).toHaveLength(0);
    expect(zeroRes.state.products.find((p) => p.id === 'p-span').stock).toBe(0);
  });

  it('rejects oversell, zero-stock, and multi-item partial failure with full atomic rollback', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    const db = controller.open();

    controller.upsertProduct({
      id: 'p-10',
      code: '3400930001003',
      name: 'Ten Stock',
      providerPrice: 100,
      stock: 10,
      batches: [{ id: 'b-10', lot: 'L10', expiry: '2027-09-01', qty: 10 }],
    });
    controller.upsertProduct({ id: 'p-5', code: '3400930001004', name: 'Five Stock', providerPrice: 200, stock: 5 });
    controller.upsertProduct({ id: 'p-0', code: '3400930001005', name: 'Zero Stock', providerPrice: 100, stock: 0 });

    // Oversell 20 when only 10 available
    const oversell = controller.completeSale({
      items: [{ productId: 'p-10', code: '3400930001003', name: 'Ten Stock', unitPrice: 100, qty: 20 }],
    });
    expect(oversell.ok).toBe(false);
    expect(oversell.errorCode).toBe('INSUFFICIENT_STOCK');
    expect(oversell.details).toMatchObject({ available: 10, requested: 20 });
    expect(controller.listSales()).toHaveLength(0);
    expect(controller.listBatches().find((b) => b.id === 'b-10').qty).toBe(10);
    expect(controller.listProducts().find((p) => p.id === 'p-10').stock).toBe(10);

    // Zero stock rejection
    const zeroSell = controller.completeSale({
      items: [{ productId: 'p-0', code: '3400930001005', name: 'Zero Stock', unitPrice: 100, qty: 1 }],
    });
    expect(zeroSell.ok).toBe(false);
    expect(zeroSell.errorCode).toBe('OUT_OF_STOCK');
    expect(controller.listSales()).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) AS cnt FROM sale_items').get().cnt).toBe(0);

    // Multi-item sale where item 1 is valid (qty 2 of 5) and item 2 oversells (qty 20 of 10)
    const multiFail = controller.completeSale({
      items: [
        { productId: 'p-5', code: '3400930001004', name: 'Five Stock', unitPrice: 200, qty: 2 },
        { productId: 'p-10', code: '3400930001003', name: 'Ten Stock', unitPrice: 100, qty: 20 },
      ],
    });
    expect(multiFail.ok).toBe(false);
    expect(multiFail.errorCode).toBe('INSUFFICIENT_STOCK');
    expect(controller.listProducts().find((p) => p.id === 'p-5').stock).toBe(5);
    expect(controller.listProducts().find((p) => p.id === 'p-10').stock).toBe(10);
    expect(controller.listBatches().find((b) => b.id === 'b-10').qty).toBe(10);
    expect(controller.listSales()).toHaveLength(0);
    expect(db.prepare('SELECT COUNT(*) AS cnt FROM sale_items').get().cnt).toBe(0);
  });

  it('rejects cash underpayment with remaining amount and rolls back all stock changes', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.upsertProduct({
      id: 'p-cash',
      code: '3400930001006',
      name: 'Cash Drug',
      providerPrice: 500,
      stock: 4,
      batches: [{ id: 'b-cash', lot: 'LCASH', expiry: '2027-10-01', qty: 4 }],
    });

    const underpaid = controller.completeSale({
      items: [{ productId: 'p-cash', code: '3400930001006', name: 'Cash Drug', unitPrice: 500, qty: 1 }],
      cashGiven: 300,
    });
    expect(underpaid.ok).toBe(false);
    expect(underpaid.errorCode).toBe('INSUFFICIENT_CASH');
    expect(underpaid.details).toMatchObject({ remaining: 200 });
    expect(controller.listSales()).toHaveLength(0);
    expect(controller.listBatches().find((b) => b.id === 'b-cash').qty).toBe(4);
    expect(controller.listProducts().find((p) => p.id === 'p-cash').stock).toBe(4);
  });

  it('migrates legacy sale_items.batch_id NO ACTION FK to ON DELETE SET NULL before depleting a batch', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const legacyFkPath = path.join(tmpDir, 'legacy-fk', 'pharmascan.db');
    fs.mkdirSync(path.dirname(legacyFkPath), { recursive: true });
    const rawDb = new DatabaseSync(legacyFkPath);
    rawDb.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        alt_codes TEXT NOT NULL DEFAULT '[]',
        format TEXT NOT NULL DEFAULT 'Manual',
        name TEXT NOT NULL,
        dci TEXT NOT NULL DEFAULT '',
        brand TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        purchase_price REAL,
        provider_price REAL NOT NULL DEFAULT 0,
        custom_price REAL,
        stock REAL NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'manual',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE batches (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        lot TEXT NOT NULL DEFAULT '',
        expiry_date TEXT NOT NULL DEFAULT '',
        serial TEXT NOT NULL DEFAULT '',
        qty REAL NOT NULL DEFAULT 0,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );
      CREATE TABLE sales (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        total REAL NOT NULL DEFAULT 0,
        cash_given REAL,
        change_due REAL,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        note TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE sale_items (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL,
        product_id TEXT,
        batch_id TEXT,
        code TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        qty REAL NOT NULL DEFAULT 1,
        unit_price REAL NOT NULL DEFAULT 0,
        line_total REAL NOT NULL DEFAULT 0,
        FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
        FOREIGN KEY (batch_id) REFERENCES batches(id)
      );
      INSERT INTO products (id, code, name, provider_price, stock, updated_at)
        VALUES ('p-leg', '3400930001007', 'Legacy FK Drug', 100, 1, '2026-01-01T00:00:00Z');
      INSERT INTO batches (id, product_id, lot, expiry_date, qty)
        VALUES ('b-leg', 'p-leg', 'LEG-1', '2027-02-01', 1);
      INSERT INTO sales (id, created_at, total)
        VALUES ('s-prev', '2026-01-02T00:00:00Z', 100);
      INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total)
        VALUES ('si-prev', 's-prev', 'p-leg', 'b-leg', '3400930001007', 'Legacy FK Drug', 1, 100, 100);
    `);
    rawDb.close();

    controller = createDatabaseController({ dbPath: legacyFkPath, isPackaged: true });
    const db = controller.open();

    const fk = db.prepare('PRAGMA foreign_key_list(sale_items);').all().find((r) => r.from === 'batch_id');
    expect(fk.on_delete).toBe('SET NULL');
    expect(db.prepare('PRAGMA foreign_key_check;').all()).toHaveLength(0);

    // Completing a sale that depletes & deletes b-leg must NOT throw SQLITE_CONSTRAINT_FOREIGNKEY
    const res = controller.completeSale({
      items: [{ productId: 'p-leg', code: '3400930001007', name: 'Legacy FK Drug', unitPrice: 100, qty: 1 }],
    });
    expect(res.ok).toBe(true);
    expect(controller.listBatches().find((b) => b.id === 'b-leg')).toBeUndefined();
    expect(res.state.batches.filter((b) => b.productId === 'p-leg')).toHaveLength(0);
    expect(res.state.products.find((p) => p.id === 'p-leg').stock).toBe(0);

    // Historical sale_item is preserved with batch_id === null
    const prevItem = db.prepare('SELECT id, batch_id FROM sale_items WHERE id = ?').get('si-prev');
    expect(prevItem).toEqual({ id: 'si-prev', batch_id: null });
  });

  it('handles saveProductAtomic last-batch removal, integer batch coercion, and validation', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();
    expect(controller.createSale).toBeUndefined();

    // Validation rejects missing code/name
    const bad = controller.saveProductAtomic({ code: '  ', name: '' });
    expect(bad.ok).toBe(false);
    expect(bad.errorCode).toBe('INVALID_PRODUCT');

    // Create with 1 batch of qty 10
    const created = controller.saveProductAtomic(
      {
        id: 'p-last-batch',
        code: '3400930002001',
        name: 'Last Batch Drug',
        providerPrice: 100,
        stock: 99,
        batches: [{ id: 'b-only', lot: 'ONLY', expiry: '2027-06-01', qty: 10 }],
      },
      { clearDemoFlag: true }
    );
    expect(created.ok).toBe(true);
    expect(created.product.stock).toBe(10);
    expect(created.state.isDemoData).toBe(false);

    // Removing the last batch with manual stock 5 MUST persist stock === 5 (NOT revert to 10)
    const cleared = controller.saveProductAtomic({
      ...created.product,
      stock: 5,
      batches: [],
    });
    expect(cleared.ok).toBe(true);
    expect(controller.listBatches().filter((b) => b.productId === 'p-last-batch')).toHaveLength(0);
    expect(cleared.product.stock).toBe(5);

    // Fractional batch qty is coerced to integer via clampStockInt (4.8 -> 4)
    const frac = controller.saveProductAtomic({
      ...cleared.product,
      batches: [{ id: 'b-frac', lot: 'FRAC', expiry: '2027-08-01', qty: 4.8 }],
    });
    expect(frac.ok).toBe(true);
    expect(controller.listBatches().find((b) => b.id === 'b-frac').qty).toBe(4);
    expect(frac.product.stock).toBe(4);

    // Fractional qty in addBatchAtomic (3.9 -> 3; 0.7 -> rejected INVALID_QTY)
    const badAdd = controller.addBatchAtomic('p-last-batch', { lot: 'TINY', expiry: '2027-09-01', qty: 0.7 });
    expect(badAdd.ok).toBe(false);
    expect(badAdd.errorCode).toBe('INVALID_QTY');

    const addedFrac = controller.addBatchAtomic('p-last-batch', { lot: 'FRAC2', expiry: '2027-10-01', qty: 3.9 });
    expect(addedFrac.ok).toBe(true);
    expect(addedFrac.batch.qty).toBe(3);
    expect(addedFrac.state.products.find((p) => p.id === 'p-last-batch').stock).toBe(7);
  });

  it('supports addBatchAtomic, adjustBatchQtyAtomic (deleting at 0 safely), and adjustProductStockAtomic', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.saveProductAtomic({
      id: 'p-bat',
      code: '3400930002002',
      name: 'Batched Product',
      providerPrice: 120,
      stock: 0,
    });
    controller.saveProductAtomic({
      id: 'p-unbat',
      code: '3400930002003',
      name: 'Unbatched Product',
      providerPrice: 80,
      stock: 2,
    });

    // Adding batch to unbatched product syncs stock
    const b1 = controller.addBatchAtomic('p-bat', { id: 'b-adj-1', lot: 'L1', expiry: '2027-05-01', qty: 3 });
    expect(b1.ok).toBe(true);
    expect(b1.state.products.find((p) => p.id === 'p-bat').stock).toBe(3);

    // Reference batch in a partial sale (3 -> 2)
    const sale = controller.completeSale({
      items: [{ productId: 'p-bat', code: '3400930002002', name: 'Batched Product', unitPrice: 120, qty: 1 }],
    });
    expect(sale.ok).toBe(true);
    expect(sale.sale.items[0].batchId).toBe('b-adj-1');

    // Direct stock adjustment blocked when batches exist
    const blocked = controller.adjustProductStockAtomic('p-bat', 1);
    expect(blocked.ok).toBe(false);
    expect(blocked.errorCode).toBe('PRODUCT_HAS_BATCHES');

    // Decrementing batch to 0 deletes it safely without FK errors and syncs stock to 0
    const depleted = controller.adjustBatchQtyAtomic('b-adj-1', -2);
    expect(depleted.ok).toBe(true);
    expect(depleted.deleted).toBe(true);
    expect(depleted.qty).toBe(0);
    expect(controller.listBatches().find((b) => b.id === 'b-adj-1')).toBeUndefined();
    expect(depleted.state.products.find((p) => p.id === 'p-bat').stock).toBe(0);
    expect(controller.listSales()[0].items[0].batchId).toBeNull();

    // Unbatched adjustment clamps at 0
    expect(controller.adjustProductStockAtomic('p-unbat', 3).stock).toBe(5);
    expect(controller.adjustProductStockAtomic('p-unbat', -10).stock).toBe(0);
  });

  it('preserves Sale rows in recordScanHistory, deduplicates product scans, and prunes beyond 50', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    // Insert 55 distinct products and record a sale first
    for (let i = 1; i <= 55; i++) {
      controller.saveProductAtomic({
        id: `ph-${i}`,
        code: `6130000000${String(i).padStart(3, '0')}`,
        name: `Med ${i}`,
        providerPrice: 100,
        stock: 5,
      });
    }
    const sale = controller.completeSale({
      items: [{ productId: 'ph-1', code: '6130000000001', name: 'Med 1', unitPrice: 100, qty: 1 }],
    });
    expect(sale.ok).toBe(true);

    // Record repeated scans + 55 distinct product scans (same-ms safe via rowid DESC)
    controller.recordScanHistory({ productId: 'ph-1', name: 'Med 1', code: '6130000000001', format: 'EAN-13', price: 100, timestamp: '10:00' });
    for (let i = 1; i <= 55; i++) {
      controller.recordScanHistory({
        productId: `ph-${i}`,
        name: `Med ${i}`,
        code: `6130000000${String(i).padStart(3, '0')}`,
        format: 'EAN-13',
        price: 100,
        timestamp: '10:01',
      });
    }

    const history = controller.listScanHistory();
    const saleRows = history.filter((h) => h.format === 'Sale');
    const nonSaleRows = history.filter((h) => h.format !== 'Sale');
    expect(saleRows).toHaveLength(1);
    expect(nonSaleRows).toHaveLength(50);
    // Deduplicated per product and newest-first (ph-55 at top of non-Sale rows)
    expect(nonSaleRows[0].productId).toBe('ph-55');
    expect(nonSaleRows.filter((h) => h.productId === 'ph-55')).toHaveLength(1);
  });

  it('supports resetDemoData, clearAllData, and safe restoreJsonState (including orphan batch filtering)', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.saveSettings({ currency: '€', language: 'fr' });
    controller.saveProviderMappings([{ id: 'pm-keep', name: 'Alpha', mapping: { code: '0', name: '1', price: '2' } }]);

    // Reset demo loads seed products/batches and sets isDemoData=true
    const demo = controller.resetDemoData();
    expect(demo.ok).toBe(true);
    expect(demo.state.isDemoData).toBe(true);
    expect(demo.state.products.length).toBeGreaterThan(0);

    // Clear all empties products/batches/history/providerMappings while preserving settings
    const cleared = controller.clearAllData();
    expect(cleared.ok).toBe(true);
    expect(cleared.state.products).toHaveLength(0);
    expect(cleared.state.batches).toHaveLength(0);
    expect(cleared.state.scanHistory).toHaveLength(0);
    expect(cleared.state.settings.currency).toBe('€');
    expect(cleared.state.settings.language).toBe('fr');
    expect(cleared.state.providerMappings).toHaveLength(0);
    expect(cleared.state.isDemoData).toBe(false);

    // Seed an item so we can verify invalid restore does NOT mutate DB
    controller.saveProductAtomic({ id: 'p-stay', code: '1111111111111', name: 'Stay', providerPrice: 10, stock: 5 });
    const badRestore = controller.restoreJsonState({ notProducts: [] });
    expect(badRestore.ok).toBe(false);
    expect(badRestore.errorCode).toBe('INVALID_BACKUP');
    expect(controller.listProducts()[0].id).toBe('p-stay');

    // Valid restore deletes old batches BEFORE saving unbatched products and filters orphan batches
    const restored = controller.restoreJsonState({
      products: [
        { id: 'p-rest-unbat', code: '2222222222222', name: 'Unbatched Restored', providerPrice: 50, stock: 9 },
        { id: 'p-rest-bat', code: '3333333333333', name: 'Batched Restored', providerPrice: 70, stock: 99 },
      ],
      batches: [
        { id: 'b-rest', productId: 'p-rest-bat', lot: 'RB1', expiry: '2028-01-01', qty: 4.9 },
        { id: 'b-orphan', productId: 'does-not-exist', lot: 'BAD', expiry: '2028-01-01', qty: 5 },
      ],
      providerMappings: [{ id: 'pm-rest', name: 'Beta', mapping: { code: '0' } }],
      settings: { currency: 'DA', language: 'ar' },
    });
    expect(restored.ok).toBe(true);
    expect(restored.state.products.find((p) => p.id === 'p-rest-unbat').stock).toBe(9);
    expect(restored.state.products.find((p) => p.id === 'p-rest-bat').stock).toBe(4);
    expect(restored.state.batches).toHaveLength(1);
    expect(restored.state.batches[0].id).toBe('b-rest');
    expect(restored.state.providerMappings[0].id).toBe('pm-rest');
    expect(restored.state.settings.language).toBe('ar');
    expect(restored.state.isDemoData).toBe(false);
  });

  it('computes timezone-safe getTodaySalesSummary strictly within local day boundaries', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    const db = controller.open();

    const targetDate = '2026-06-15';
    const insideMorning = new Date(2026, 5, 15, 0, 1, 0, 0).toISOString();
    const insideNight = new Date(2026, 5, 15, 23, 59, 0, 0).toISOString();
    const prevDay = new Date(2026, 5, 14, 23, 59, 59, 999).toISOString();
    const nextDay = new Date(2026, 5, 16, 0, 0, 0, 0).toISOString();

    const insSale = db.prepare(
      'INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note) VALUES (?, ?, ?, NULL, NULL, ?, ?)'
    );
    const insItem = db.prepare(
      'INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?)'
    );

    insSale.run('s-prev', prevDay, 500, 'cash', '');
    insItem.run('si-prev-d', 's-prev', '1', 'Prev', 5, 100, 500);

    insSale.run('s-am', insideMorning, 100.1, 'cash', '');
    insItem.run('si-am', 's-am', '2', 'AM', 1, 100.1, 100.1);

    insSale.run('s-pm', insideNight, 250.2, 'cash', '');
    insItem.run('si-pm', 's-pm', '3', 'PM', 2, 125.1, 250.2);

    insSale.run('s-next', nextDay, 999, 'cash', '');
    insItem.run('si-next', 's-next', '4', 'Next', 9, 111, 999);

    const summary = controller.getTodaySalesSummary(targetDate);
    expect(summary.date).toBe(targetDate);
    expect(summary.saleCount).toBe(2);
    expect(summary.totalUnits).toBe(3);
    expect(summary.totalRevenue).toBe(350.3);
    expect(summary.sales.map((s) => s.id)).toEqual(['s-pm', 's-am']);
  });

  it('keeps previewImportProducts read-only parity and supports stockMode add while preserving overrides', () => {
    controller = createDatabaseController({ dbPath, isPackaged: true });
    controller.open();

    controller.saveProductAtomic({
      id: 'p-imp-ex',
      code: '03400930000230',
      altCodes: ['3400930000230'],
      name: 'Doliprane 1000mg',
      tags: ['Manual Tag'],
      notes: 'Pharmacist note',
      providerPrice: 185,
      customPrice: 230,
      stock: 10,
      batches: [{ id: 'b-imp-ex', lot: 'DLP-1', expiry: '2027-05-01', qty: 10 }],
    });
    controller.saveProductAtomic({
      id: 'p-imp-unbat',
      code: '6130001000999',
      name: 'Unbatched Para',
      providerPrice: 400,
      stock: 5,
    });

    const rows = [
      // Matches 14-digit GTIN via 13-digit EAN -> customPreserved, increments lot DLP-1 by 6
      { code: '3400930000230', name: 'Ignored Rename', providerPrice: '1 195,50', tags: 'Overwrite', lot: 'DLP-1', expiry: '2027-05-01', stock: '6' },
      // Existing unbatched item with no lot/expiry -> increments stock by 4
      { code: '6130001000999', name: 'Unbatched Para', providerPrice: '1,420.00', stock: '4' },
      // New item + duplicate in same file
      { code: '6130008887776', name: 'New Item', providerPrice: '300', stock: '8' },
      { code: '6130008887776', name: 'New Item', providerPrice: '310', stock: '2' },
      // Invalid row
      { code: '', name: 'Bad', providerPrice: 100 },
    ];

    const preview = controller.previewImportProducts(rows);
    expect(preview).toEqual({ newCount: 1, updateCount: 2, customPreserved: 1, invalidCount: 1 });
    // Read-only: DB untouched
    expect(controller.listProducts()).toHaveLength(2);
    expect(controller.listBatches().find((b) => b.id === 'b-imp-ex').qty).toBe(10);

    const applied = controller.importProductsUpsert(rows, { stockMode: 'add' });
    expect(applied.newCount).toBe(preview.newCount);
    expect(applied.updateCount).toBe(preview.updateCount);
    expect(applied.customPreserved).toBe(preview.customPreserved);
    expect(applied.invalidCount).toBe(preview.invalidCount);

    const ex = applied.state.products.find((p) => p.id === 'p-imp-ex');
    expect(ex.providerPrice).toBe(1195.5);
    expect(ex.customPrice).toBe(230);
    expect(ex.tags).toEqual(['Manual Tag']);
    expect(ex.notes).toBe('Pharmacist note');
    expect(ex.stock).toBe(16);
    expect(controller.listBatches().find((b) => b.id === 'b-imp-ex').qty).toBe(16);

    const unbat = applied.state.products.find((p) => p.id === 'p-imp-unbat');
    expect(unbat.providerPrice).toBe(1420);
    expect(unbat.stock).toBe(9);

    const added = applied.state.products.find((p) => p.code === '6130008887776');
    expect(added.providerPrice).toBe(310);
    expect(added.stock).toBe(10);
  });

  describe('Owner PIN lock & anti-theft guards', () => {
    it('starts unlocked when no PIN is set and never leaks PIN hash/salt/raw PIN via settings', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      expect(controller.getOwnerAuthStatus()).toMatchObject({ hasPin: false, unlocked: true });
      expect(controller.getAllState().ownerAuth).toMatchObject({ hasPin: false, unlocked: true });

      // Invalid format rejected
      const badFmt = controller.setOwnerPin({ newPin: '12ab' });
      expect(badFmt.ok).toBe(false);
      expect(badFmt.errorCode).toBe('INVALID_PIN_FORMAT');

      const setRes = controller.setOwnerPin({ newPin: '2580' });
      expect(setRes.ok).toBe(true);
      expect(setRes.ownerAuth).toMatchObject({ hasPin: true, unlocked: true, autoLockMinutes: 10 });

      const publicSettings = controller.getSettings();
      expect(publicSettings._owner_pin_hash).toBeUndefined();
      expect(publicSettings._owner_pin_salt).toBeUndefined();
      expect(publicSettings._owner_auto_lock_minutes).toBeUndefined();

      const rawValues = db.prepare('SELECT key, value FROM settings').all();
      expect(rawValues.some((r) => String(r.value).includes('2580'))).toBe(false);
      expect(rawValues.some((r) => r.key === '_owner_pin_hash')).toBe(true);
      expect(rawValues.some((r) => r.key === '_owner_pin_salt')).toBe(true);
    });

    it('blocks all protected atomic & legacy mutations when locked while keeping sales, scans, language, and audio open', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.saveProductAtomic({
        id: 'p-sec-1',
        code: '6130002000111',
        name: 'Protected Med',
        providerPrice: 200,
        stock: 5,
        batches: [{ id: 'b-sec-1', lot: 'SEC1', expiry: '2028-01-01', qty: 5 }],
      });
      controller.saveProductAtomic({
        id: 'p-sec-unbat',
        code: '6130002000222',
        name: 'Unbatched Med',
        providerPrice: 100,
        stock: 4,
      });

      controller.setOwnerPin({ newPin: '1234' });
      controller.lockOwnerSession();
      expect(controller.getOwnerAuthStatus().unlocked).toBe(false);

      // Atomic writers return OWNER_LOCKED without mutating state
      expect(controller.saveProductAtomic({ id: 'p-hack', code: '999', name: 'Hack', providerPrice: 1, stock: 1 }).errorCode).toBe('OWNER_LOCKED');
      expect(controller.deleteProductAtomic('p-sec-1').errorCode).toBe('OWNER_LOCKED');
      expect(controller.addBatchAtomic('p-sec-1', { lot: 'X', expiry: '2028-01-01', qty: 2 }).errorCode).toBe('OWNER_LOCKED');
      expect(controller.adjustBatchQtyAtomic('b-sec-1', -2).errorCode).toBe('OWNER_LOCKED');
      expect(controller.adjustProductStockAtomic('p-sec-unbat', -2).errorCode).toBe('OWNER_LOCKED');
      expect(controller.importProductsUpsert([{ code: '888', name: 'Imp', providerPrice: 10 }]).errorCode).toBe('OWNER_LOCKED');
      expect(controller.resetDemoData().errorCode).toBe('OWNER_LOCKED');
      expect(controller.clearAllData().errorCode).toBe('OWNER_LOCKED');
      expect(controller.restoreJsonState({ products: [] }).errorCode).toBe('OWNER_LOCKED');
      expect(controller.setOwnerAutoLockMinutes(5).errorCode).toBe('OWNER_LOCKED');

      // Protected settings change rejected
      const badSettings = controller.saveSettings({ ...controller.getSettings(), currency: '€', language: 'en' });
      expect(badSettings.ok).toBe(false);
      expect(badSettings.errorCode).toBe('OWNER_LOCKED');
      expect(controller.getSettings().currency).toBe('DA');
      expect(controller.getSettings().language).toBe('fr');

      const badLangOnly = controller.saveSettings({ ...controller.getSettings(), language: 'en' });
      expect(badLangOnly.errorCode).toBe('OWNER_LOCKED');
      expect(controller.getSettings().language).toBe('fr');

      const badThreshold = controller.saveSettings({ ...controller.getSettings(), nearExpiryDays: 30 });
      expect(badThreshold.errorCode).toBe('OWNER_LOCKED');

      // Legacy bulk writers throw Error with code='OWNER_LOCKED'
      expect(() => controller.saveProducts([])).toThrow(/Owner PIN required/);
      expect(() => controller.upsertProduct({ id: 'p-x', code: '1', name: 'X' })).toThrow(/Owner PIN required/);
      expect(() => controller.deleteProduct('p-sec-1')).toThrow(/Owner PIN required/);
      expect(() => controller.saveBatches([])).toThrow(/Owner PIN required/);
      expect(() => controller.saveProviderMappings([])).toThrow(/Owner PIN required/);
      try {
        controller.saveProducts([]);
      } catch (err) {
        expect(err.code).toBe('OWNER_LOCKED');
      }

      // Employee-safe operations STILL WORK while locked (audioEnabled only)
      const safeSettings = controller.saveSettings({
        ...controller.getSettings(),
        audioEnabled: false,
      });
      expect(safeSettings.language).toBe('fr');
      expect(safeSettings.audioEnabled).toBe(false);
      expect(safeSettings.currency).toBe('DA');

      const sale = controller.completeSale({
        items: [{ productId: 'p-sec-1', code: '6130002000111', name: 'Protected Med', unitPrice: 200, qty: 2 }],
        cashGiven: 500,
      });
      expect(sale.ok).toBe(true);
      expect(sale.state.products.find((p) => p.id === 'p-sec-1').stock).toBe(3);

      const scan = controller.recordScanHistory({
        productId: 'p-sec-1',
        name: 'Protected Med',
        code: '6130002000111',
        format: 'EAN-13',
        price: 200,
        timestamp: '10:00',
      });
      expect(scan.ok).toBe(true);

      // Re-verify protected items stayed intact
      expect(controller.listProducts()).toHaveLength(2);
      expect(controller.listBatches().find((b) => b.id === 'b-sec-1').qty).toBe(3);
    });

    it('enforces 5-attempt lockout, auto-lock timeout, change/disable PIN, and locked startup on reopen', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const t0 = 1_700_000_000_000;
      controller.setOwnerPin({ newPin: '4321' }, t0);
      expect(controller.setOwnerAutoLockMinutes(5, t0).ok).toBe(true);
      controller.lockOwnerSession(t0);

      // 4 wrong attempts -> INVALID_PIN
      for (let i = 0; i < 4; i++) {
        const fail = controller.unlockOwnerSession('0000', t0 + i * 100);
        expect(fail.ok).toBe(false);
        expect(fail.errorCode).toBe('INVALID_PIN');
      }
      // 5th wrong attempt -> 30s lockout
      const fifth = controller.unlockOwnerSession('0000', t0 + 400);
      expect(fifth.ok).toBe(false);
      expect(fifth.errorCode).toBe('PIN_LOCKED_OUT');
      expect(fifth.retryAfterSec).toBe(30);

      // Even correct PIN is blocked during cooldown
      const duringCooldown = controller.unlockOwnerSession('4321', t0 + 5_000);
      expect(duringCooldown.ok).toBe(false);
      expect(duringCooldown.errorCode).toBe('PIN_LOCKED_OUT');

      // After cooldown expires, correct PIN unlocks
      const unlocked = controller.unlockOwnerSession('4321', t0 + 31_000);
      expect(unlocked.ok).toBe(true);
      expect(controller.isOwnerUnlocked(t0 + 31_000)).toBe(true);

      // Auto-lock after 5 minutes of inactivity
      expect(controller.isOwnerUnlocked(t0 + 31_000 + 4 * 60_000)).toBe(true);
      expect(controller.isOwnerUnlocked(t0 + 31_000 + 5 * 60_000)).toBe(false);

      // Change PIN requires correct current PIN
      const badChange = controller.setOwnerPin({ currentPin: '9999', newPin: '5678' }, t0 + 600_000);
      expect(badChange.ok).toBe(false);
      expect(badChange.errorCode).toBe('INVALID_PIN');

      const goodChange = controller.setOwnerPin({ currentPin: '4321', newPin: '567890' }, t0 + 600_100);
      expect(goodChange.ok).toBe(true);
      expect(goodChange.ownerAuth.unlocked).toBe(true);

      // Reopening DB starts locked when PIN exists
      controller.close();
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();
      expect(controller.getOwnerAuthStatus(t0 + 600_200)).toMatchObject({
        hasPin: true,
        unlocked: false,
      });

      // Old PIN fails, new PIN unlocks (use current wall-clock time before calling restoreJsonState)
      expect(controller.unlockOwnerSession('4321', t0 + 600_300).ok).toBe(false);
      expect(controller.unlockOwnerSession('567890').ok).toBe(true);

      // JSON restore must NOT overwrite or clear Owner PIN keys
      const restore = controller.restoreJsonState({
        products: [{ id: 'p-r', code: '111', name: 'R', providerPrice: 10, stock: 1 }],
        settings: { _owner_pin_hash: '', _owner_pin_salt: '', currency: 'DZD' },
      });
      expect(restore.ok).toBe(true);
      expect(controller.isOwnerPinSet()).toBe(true);

      // Disable PIN requires current PIN and restores default unlocked state
      expect(controller.disableOwnerPin('1111').ok).toBe(false);
      const disabled = controller.disableOwnerPin('567890');
      expect(disabled.ok).toBe(true);
      expect(controller.getOwnerAuthStatus()).toMatchObject({
        hasPin: false,
        unlocked: true,
      });
    });
  });

  describe('stock purchases ledger & 3/6/12-month period statistics', () => {
    it('creates stock_purchases, monthly_stats_archive tables and all 5 reporting indexes', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
      );
      expect(tables.has('stock_purchases')).toBe(true);
      expect(tables.has('monthly_stats_archive')).toBe(true);

      const indexes = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map((r) => r.name)
      );
      expect(indexes.has('idx_sales_created_at')).toBe(true);
      expect(indexes.has('idx_sale_items_product_id')).toBe(true);
      expect(indexes.has('idx_stock_purchases_created_at')).toBe(true);
      expect(indexes.has('idx_stock_purchases_product_id')).toBe(true);
      expect(indexes.has('idx_scan_history_scanned_at')).toBe(true);
    });

    it('auto-logs stock-in purchases accurately with purchasePrice -> providerPrice fallback and avoids phantom logs', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      const getPurchases = () =>
        db.prepare('SELECT * FROM stock_purchases ORDER BY rowid ASC').all();

      // 1) saveProductAtomic uses purchasePrice when set
      controller.saveProductAtomic({
        id: 'p-pp',
        code: '6130003000111',
        name: 'With Purchase Price',
        purchasePrice: 120.5,
        providerPrice: 180,
        stock: 4,
      });
      // 2) saveProductAtomic falls back to providerPrice when purchasePrice is null
      controller.saveProductAtomic({
        id: 'p-fb',
        code: '6130003000222',
        name: 'Fallback Price',
        purchasePrice: null,
        providerPrice: 250,
        stock: 2,
      });

      // Restock edit upward (+3 -> 5) logs edit_restock; downward (-2 -> 3) does NOT log
      controller.saveProductAtomic({
        id: 'p-fb',
        code: '6130003000222',
        name: 'Fallback Price',
        purchasePrice: null,
        providerPrice: 250,
        stock: 5,
      });
      controller.saveProductAtomic({
        id: 'p-fb',
        code: '6130003000222',
        name: 'Fallback Price',
        purchasePrice: null,
        providerPrice: 250,
        stock: 3,
      });

      // 3) addBatchAtomic (with explicit unitCost override) + adjustBatchQtyAtomic (+ logs, - does not)
      const bAdd = controller.addBatchAtomic('p-pp', {
        id: 'b-sp-1',
        lot: 'SP-L1',
        expiry: '2028-05-01',
        qty: 6,
        unitCost: 110,
      });
      expect(bAdd.ok).toBe(true);
      expect(controller.adjustBatchQtyAtomic('b-sp-1', 2).ok).toBe(true);
      expect(controller.adjustBatchQtyAtomic('b-sp-1', -1).ok).toBe(true);

      // 4) adjustProductStockAtomic (+ logs, - does not)
      expect(controller.adjustProductStockAtomic('p-fb', 4).ok).toBe(true);
      expect(controller.adjustProductStockAtomic('p-fb', -2).ok).toBe(true);

      // 5) importProductsUpsert: new product, existing batched w/ lot add, existing batched w/o lot (NO phantom!), existing unbatched w/o lot add
      controller.importProductsUpsert(
        [
          { code: '6130003000333', name: 'New Imported', providerPrice: 400, purchasePrice: 300, stock: 5 },
          { code: '6130003000111', name: 'With Purchase Price', providerPrice: 180, lot: 'SP-L1', expiry: '2028-05-01', stock: 3 },
          // Existing batched product with NO lot and NO expiry -> MUST NOT log phantom purchase!
          { code: '6130003000111', name: 'With Purchase Price', providerPrice: 180, stock: 99 },
          // Existing unbatched product with NO lot and NO expiry -> increments stock and logs!
          { code: '6130003000222', name: 'Fallback Price', providerPrice: 250, stock: 2 },
        ],
        { stockMode: 'add' }
      );

      const rows = getPurchases();
      expect(rows.map((r) => ({ src: r.source, code: r.code, qty: r.qty, cost: r.unit_cost, total: r.line_total }))).toEqual([
        { src: 'quick_add', code: '6130003000111', qty: 4, cost: 120.5, total: 482 },
        { src: 'quick_add', code: '6130003000222', qty: 2, cost: 250, total: 500 },
        { src: 'edit_restock', code: '6130003000222', qty: 3, cost: 250, total: 750 },
        { src: 'add_batch', code: '6130003000111', qty: 6, cost: 110, total: 660 },
        { src: 'batch_adjust', code: '6130003000111', qty: 2, cost: 120.5, total: 241 },
        { src: 'stock_adjust', code: '6130003000222', qty: 4, cost: 250, total: 1000 },
        { src: 'supplier_import', code: '6130003000333', qty: 5, cost: 300, total: 1500 },
        { src: 'supplier_import', code: '6130003000111', qty: 3, cost: 120.5, total: 361.5 },
        { src: 'supplier_import', code: '6130003000222', qty: 2, cost: 250, total: 500 },
      ]);

      // resetDemoData must NOT log fake purchases or erase stock_purchases; clearAllData wipes stock_purchases
      const countBefore = getPurchases().length;
      controller.resetDemoData();
      expect(getPurchases()).toHaveLength(countBefore);
      controller.clearAllData();
      expect(getPurchases()).toHaveLength(0);
    });

    it('computes exact 3/6/12-month statistics without multi-item JOIN double-counting and enforces Owner PIN', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      // Anchor date: 2026-12-28 local
      const anchor = new Date(2026, 11, 28, 14, 0, 0, 0);
      const isoAtMonthsAgo = (m) => new Date(2026, 11 - m, 15, 10, 0, 0, 0).toISOString();

      controller.saveProductAtomic(
        { id: 'p-live-a', code: 'A1', name: 'Live Product A', providerPrice: 100, stock: 50 },
        { logPurchase: false }
      );
      controller.saveProductAtomic(
        { id: 'p-live-b', code: 'B1', name: 'Live Product B', providerPrice: 200, stock: 50 },
        { logPurchase: false }
      );
      controller.saveProductAtomic(
        { id: 'p-gone', code: 'G1', name: 'Deleted Med', providerPrice: 50, stock: 10 },
        { logPurchase: false }
      );

      const insSale = db.prepare(
        'INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note) VALUES (?, ?, ?, NULL, NULL, ?, ?)'
      );
      const insItem = db.prepare(
        'INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)'
      );
      const insPurch = db.prepare(
        'INSERT INTO stock_purchases (id, created_at, product_id, code, name, qty, unit_cost, line_total, source, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );

      // 1 month ago (inside 3/6/12): MULTI-ITEM sale (2 products in 1 checkout!)
      insSale.run('s-1m', isoAtMonthsAgo(1), 700, 'cash', '');
      insItem.run('si-1m-a', 's-1m', 'p-live-a', 'A1', 'Old Name A', 2, 150, 300);
      insItem.run('si-1m-b', 's-1m', 'p-live-b', 'B1', 'Live Product B', 1, 400, 400);
      insPurch.run('sp-1m-a', isoAtMonthsAgo(1), 'p-live-a', 'A1', 'Old Name A', 4, 100, 400, 'add_batch', '');

      // 4 months ago (inside 6/12, outside 3): deleted product sale + purchase
      insSale.run('s-4m', isoAtMonthsAgo(4), 150, 'cash', '');
      insItem.run('si-4m-g', 's-4m', 'p-gone', 'G1', 'Deleted Med', 3, 50, 150);
      insPurch.run('sp-4m-g', isoAtMonthsAgo(4), 'p-gone', 'G1', 'Deleted Med', 5, 30, 150, 'quick_add', '');

      // 8 months ago (inside 12, outside 3/6)
      insSale.run('s-8m', isoAtMonthsAgo(8), 200, 'cash', '');
      insItem.run('si-8m-a', 's-8m', 'p-live-a', 'A1', 'Live Product A', 1, 200, 200);

      // 15 months ago (outside 3/6/12)
      insSale.run('s-15m', isoAtMonthsAgo(15), 999, 'cash', '');
      insItem.run('si-15m-a', 's-15m', 'p-live-a', 'A1', 'Live Product A', 9, 111, 999);

      // Archive sample row
      db.prepare(
        'INSERT INTO monthly_stats_archive (month, sales_count, sales_units, sales_total, purchases_count, purchases_units, purchases_total, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run('2025-01', 10, 25, 4500, 3, 30, 2000, '2026-01-01T00:00:00Z');

      // Delete p-gone so ON DELETE SET NULL marks its rows deleted
      controller.deleteProductAtomic('p-gone');

      // Invalid periods rejected
      expect(controller.getPeriodStatistics(1, anchor).errorCode).toBe('INVALID_PERIOD');
      expect(controller.getPeriodStatistics(12.5, anchor).errorCode).toBe('INVALID_PERIOD');
      expect(controller.getPeriodStatistics('3', anchor).errorCode).toBe('INVALID_PERIOD');

      // 3-month stats: ONLY s-1m (salesCount=1, revenue=700 NOT 1400!), units=3
      const s3 = controller.getPeriodStatistics(3, anchor);
      expect(s3.ok).toBe(true);
      expect(s3.summary).toEqual({
        salesCount: 1,
        totalSalesUnits: 3,
        totalSalesRevenue: 700,
        purchasesCount: 1,
        totalPurchasesUnits: 4,
        totalPurchasesCost: 400,
        netBalance: 300,
      });
      expect(s3.monthlyBreakdown).toHaveLength(1);
      expect(s3.monthlyBreakdown[0]).toMatchObject({
        month: '2026-11',
        salesCount: 1,
        salesUnits: 3,
        salesTotal: 700,
        purchasesCount: 1,
        purchasesUnits: 4,
        purchasesTotal: 400,
        net: 300,
      });
      // Live name preferred over historical 'Old Name A'
      const p3A = s3.products.find((p) => p.productId === 'p-live-a');
      expect(p3A).toMatchObject({
        name: 'Live Product A',
        isDeleted: false,
        qtyBought: 4,
        totalBought: 400,
        avgBuyPrice: 100,
        qtySold: 2,
        totalSold: 300,
        avgSellPrice: 150,
        net: -100,
      });
      expect(s3.archivedMonths).toHaveLength(1);
      expect(s3.archivedMonths[0].month).toBe('2025-01');

      // 6-month stats include deleted product (isDeleted: true)
      const s6 = controller.getPeriodStatistics(6, anchor);
      expect(s6.summary).toMatchObject({
        salesCount: 2,
        totalSalesUnits: 6,
        totalSalesRevenue: 850,
        purchasesCount: 2,
        totalPurchasesUnits: 9,
        totalPurchasesCost: 550,
        netBalance: 300,
      });
      const delRow = s6.products.find((p) => p.code === 'G1');
      expect(delRow).toMatchObject({
        name: 'Deleted Med',
        isDeleted: true,
        qtyBought: 5,
        totalBought: 150,
        avgBuyPrice: 30,
        qtySold: 3,
        totalSold: 150,
        avgSellPrice: 50,
        net: 0,
      });

      // 12-month stats include 8m ago (exclude 15m ago)
      const s12 = controller.getPeriodStatistics(12, anchor);
      expect(s12.summary).toMatchObject({
        salesCount: 3,
        totalSalesUnits: 7,
        totalSalesRevenue: 1050,
        purchasesCount: 2,
        totalPurchasesUnits: 9,
        totalPurchasesCost: 550,
        netBalance: 500,
      });

      // Owner PIN locks getPeriodStatistics while keeping getTodaySalesSummary open
      controller.setOwnerPin({ newPin: '2580' });
      controller.lockOwnerSession();
      expect(controller.getPeriodStatistics(3, anchor).errorCode).toBe('OWNER_LOCKED');
      expect(controller.getTodaySalesSummary('2026-12-28').saleCount).toBe(0);
    });
  });

  describe('scan_history cap, DB stats, 13-month archiving, and VACUUM compaction', () => {
    it('caps scan_history at 50 Sale + 50 non-Sale rows without touching sales tables or reports', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.saveProductAtomic(
        { id: 'p-cap', code: '6130009000111', name: 'Cap Med', providerPrice: 100, stock: 100 },
        { logPurchase: false }
      );

      for (let i = 1; i <= 56; i++) {
        const res = controller.completeSale({
          items: [{ productId: 'p-cap', code: '6130009000111', name: 'Cap Med', unitPrice: 100, qty: 1 }],
        });
        expect(res.ok).toBe(true);
      }

      const history = controller.listScanHistory();
      expect(history.filter((h) => h.format === 'Sale')).toHaveLength(50);
      expect(controller.listSales()).toHaveLength(56);

      const stats3 = controller.getPeriodStatistics(3);
      expect(stats3.summary.salesCount).toBe(56);
      expect(stats3.summary.totalSalesUnits).toBe(56);
      expect(stats3.summary.totalSalesRevenue).toBe(5600);
    });

    it('archives >13m records (enforcing 13m floor), prevents multi-item double-counting, compacts via VACUUM, and stays idempotent', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      const fixedNow = new Date(2026, 11, 28, 12, 0, 0, 0);
      const isoAtMonthsAgo = (m) => new Date(2026, 11 - m, 10, 11, 0, 0, 0).toISOString();

      const insSale = db.prepare(
        'INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note) VALUES (?, ?, ?, NULL, NULL, ?, ?)'
      );
      const insItem = db.prepare(
        'INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?)'
      );
      const insPurch = db.prepare(
        'INSERT INTO stock_purchases (id, created_at, product_id, code, name, qty, unit_cost, line_total, source, note) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)'
      );

      // 15 months ago (2025-09): multi-item sale (2 products in 1 sale!) + purchase
      insSale.run('s-old-multi', isoAtMonthsAgo(15), 650.5, 'cash', '');
      insItem.run('si-old-1', 's-old-multi', 'A', 'Med A', 2, 100, 200);
      insItem.run('si-old-2', 's-old-multi', 'B', 'Med B', 3, 150.17, 450.5);
      insPurch.run('sp-old-1', isoAtMonthsAgo(15), 'A', 'Med A', 6, 80, 480, 'add_batch', '');

      // 10 months ago (2026-02): must NOT be deleted even when requesting retentionMonths: 6
      insSale.run('s-10m', isoAtMonthsAgo(10), 300, 'cash', '');
      insItem.run('si-10m', 's-10m', 'A', 'Med A', 2, 150, 300);
      insPurch.run('sp-10m', isoAtMonthsAgo(10), 'A', 'Med A', 2, 100, 200, 'quick_add', '');

      // 2 months ago (2026-10): recent
      insSale.run('s-2m', isoAtMonthsAgo(2), 500, 'cash', '');
      insItem.run('si-2m', 's-2m', 'B', 'Med B', 5, 100, 500);

      // Request 6m -> hard floor enforces 13m
      const pruneRes = controller.pruneOldRecords({ retentionMonths: 6, nowDate: fixedNow });
      expect(pruneRes.ok).toBe(true);
      expect(pruneRes.retentionMonths).toBe(13);
      expect(pruneRes.archivedMonthsCount).toBe(1);
      expect(pruneRes.deletedSales).toBe(1);
      expect(pruneRes.deletedPurchases).toBe(1);
      expect(pruneRes.compacted).toBe(true);
      expect(pruneRes.stats.prunable.salesCount).toBe(0);
      expect(pruneRes.stats.prunable.purchasesCount).toBe(0);

      // Verify monthly_stats_archive totals (NO multi-item double-counting: sales_count=1, sales_total=650.5, sales_units=5)
      const archived = db.prepare('SELECT * FROM monthly_stats_archive ORDER BY month ASC').all();
      expect(archived).toHaveLength(1);
      expect(archived[0]).toMatchObject({
        month: '2025-09',
        sales_count: 1,
        sales_units: 5,
        sales_total: 650.5,
        purchases_count: 1,
        purchases_units: 6,
        purchases_total: 480,
      });

      // Verify 10m and 2m raw rows remain intact while 15m raw rows are gone
      expect(db.prepare('SELECT id FROM sales ORDER BY id ASC').all().map((r) => r.id)).toEqual([
        's-10m',
        's-2m',
      ]);
      expect(db.prepare('SELECT id FROM stock_purchases').all().map((r) => r.id)).toEqual(['sp-10m']);
      expect(db.prepare('SELECT id FROM sale_items WHERE sale_id = ?').all('s-old-multi')).toHaveLength(0);

      // Idempotency: second call deletes nothing and preserves archive
      const second = controller.pruneOldRecords({ retentionMonths: 13, nowDate: fixedNow });
      expect(second.deletedSales).toBe(0);
      expect(second.deletedPurchases).toBe(0);
      expect(db.prepare('SELECT * FROM monthly_stats_archive').all()[0].sales_total).toBe(650.5);

      // 12-month period statistics still intact and expose archivedMonths
      const s12 = controller.getPeriodStatistics(12, fixedNow);
      expect(s12.summary).toMatchObject({
        salesCount: 2,
        totalSalesUnits: 7,
        totalSalesRevenue: 800,
        purchasesCount: 1,
        totalPurchasesUnits: 2,
        totalPurchasesCost: 200,
      });
      expect(s12.archivedMonths).toHaveLength(1);
      expect(s12.archivedMonths[0].month).toBe('2025-09');
    });

    it('reports getDatabaseStats accurately, hides _last_prune_at from settings, and enforces Owner PIN', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      const fixedNow = new Date(2026, 11, 28, 12, 0, 0, 0);
      const oldIso = new Date(2025, 8, 1, 9, 0, 0, 0).toISOString();
      db.prepare(
        'INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note) VALUES (?, ?, ?, NULL, NULL, ?, ?)'
      ).run('s-stat-old', oldIso, 120, 'cash', '');

      const stats = controller.getDatabaseStats(fixedNow);
      expect(stats.ok).toBe(true);
      expect(stats.dbSizeBytes).toBeGreaterThan(0);
      expect(stats.totalSizeBytes).toBeGreaterThanOrEqual(stats.dbSizeBytes);
      expect(stats.counts.sales).toBe(1);
      expect(stats.oldestSaleDate).toBe(oldIso);
      expect(stats.lastPruneAt).toBeNull();
      expect(stats.prunable.salesCount).toBe(1);

      // Lock via Owner PIN
      controller.setOwnerPin({ newPin: '1357' });
      controller.lockOwnerSession();
      expect(controller.getDatabaseStats(fixedNow).errorCode).toBe('OWNER_LOCKED');
      expect(controller.pruneOldRecords({ nowDate: fixedNow }).errorCode).toBe('OWNER_LOCKED');

      // Startup maintenance bypassAuth succeeds while locked
      const autoRes = controller.pruneOldRecords({
        retentionMonths: 13,
        nowDate: fixedNow,
        bypassAuth: true,
      });
      expect(autoRes.ok).toBe(true);
      expect(autoRes.deletedSales).toBe(1);
      expect(autoRes.stats.lastPruneAt).toBe(fixedNow.toISOString());
      expect(controller.getSettings()._last_prune_at).toBeUndefined();
    });
  });

  describe('Phase 7A backend hardening, authoritative pricing, and non-expired FEFO', () => {
    it('omits sales from getAllState() while listSales() returns full history', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.saveProductAtomic(
        { id: 'p-state', code: '6130007000001', name: 'State Med', providerPrice: 120, stock: 5 },
        { logPurchase: false }
      );
      const sale = controller.completeSale({
        items: [{ productId: 'p-state', qty: 2 }],
      });
      expect(sale.ok).toBe(true);
      expect('sales' in controller.getAllState()).toBe(false);
      expect(controller.listSales()).toHaveLength(1);
      expect(controller.listSales()[0].total).toBe(240);
      expect(controller.listSales()[0].items[0].code).toBe('6130007000001');
      expect(controller.listSales()[0].items[0].name).toBe('State Med');
    });

    it('enforces authoritative DB selling price (custom_price ?? provider_price) and ignores tampered unitPrice', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.saveProductAtomic(
        { id: 'p-prov', code: '6130007000010', name: 'Provider Med', providerPrice: 250, customPrice: null, stock: 5 },
        { logPurchase: false }
      );
      controller.saveProductAtomic(
        { id: 'p-cust', code: '6130007000011', name: 'Custom Med', providerPrice: 250, customPrice: 310, stock: 5 },
        { logPurchase: false }
      );

      const res = controller.completeSale({
        items: [
          { productId: 'p-prov', qty: 2, unitPrice: 0 },
          { productId: 'p-cust', qty: 1, unitPrice: 1 },
        ],
        cashGiven: 1000,
      });
      expect(res.ok).toBe(true);
      expect(res.sale.total).toBe(810); // 2 * 250 + 1 * 310
      expect(res.sale.changeDue).toBe(190);
      expect(res.sale.items[0].unitPrice).toBe(250);
      expect(res.sale.items[0].lineTotal).toBe(500);
      expect(res.sale.items[1].unitPrice).toBe(310);
      expect(res.sale.items[1].lineTotal).toBe(310);

      // Explicit negative unitPrice is still rejected
      const negPrice = controller.completeSale({
        items: [{ productId: 'p-prov', qty: 1, unitPrice: -5 }],
      });
      expect(negPrice.ok).toBe(false);
      expect(negPrice.errorCode).toBe('INVALID_QTY');
    });

    it('deducts strictly from non-expired batches on mixed stock and leaves expired batches untouched', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();
      const fixedNow = new Date(2026, 11, 31, 12, 0, 0, 0);

      controller.saveProductAtomic(
        {
          id: 'p-mix',
          code: '6130007000020',
          name: 'Mixed Expiry Med',
          providerPrice: 100,
          stock: 7,
          batches: [
            { id: 'b-exp', lot: 'EXP', expiry: '2026-12-30', qty: 2 },
            { id: 'b-today', lot: 'TODAY', expiry: '2026-12-31', qty: 5 },
          ],
        },
        { logPurchase: false }
      );

      // Selling 6 must fail with available: 5 (only non-expired units count as sellable)
      const tooMany = controller.completeSale(
        { items: [{ productId: 'p-mix', qty: 6 }] },
        fixedNow
      );
      expect(tooMany.ok).toBe(false);
      expect(tooMany.errorCode).toBe('INSUFFICIENT_STOCK');
      expect(tooMany.details).toMatchObject({ available: 5, requested: 6 });

      // Selling 3 deducts ONLY from the non-expired batch (expiring today is valid today)
      const ok = controller.completeSale(
        { items: [{ productId: 'p-mix', qty: 3 }] },
        fixedNow
      );
      expect(ok.ok).toBe(true);
      expect(controller.listBatches().find((b) => b.id === 'b-exp').qty).toBe(2);
      expect(controller.listBatches().find((b) => b.id === 'b-today').qty).toBe(2);
      expect(controller.listProducts().find((p) => p.id === 'p-mix').stock).toBe(4);
    });

    it('rejects sales with ALL_BATCHES_EXPIRED when every active batch is expired', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();
      const fixedNow = new Date(2026, 11, 31, 12, 0, 0, 0);

      controller.saveProductAtomic(
        {
          id: 'p-all-exp',
          code: '6130007000030',
          name: 'Expired Only Med',
          providerPrice: 100,
          stock: 4,
          batches: [
            { id: 'b-e1', lot: 'E1', expiry: '2026-10-01', qty: 2 },
            { id: 'b-e2', lot: 'E2', expiry: '2026-12-30', qty: 2 },
          ],
        },
        { logPurchase: false }
      );

      const res = controller.completeSale(
        { items: [{ productId: 'p-all-exp', qty: 1 }] },
        fixedNow
      );
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('ALL_BATCHES_EXPIRED');
      expect(controller.listProducts().find((p) => p.id === 'p-all-exp').stock).toBe(4);
      expect(controller.listSales()).toHaveLength(0);
    });

    it('logs accurate stock_purchases delta when replacing an expired batch with a new batch', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      controller.saveProductAtomic(
        {
          id: 'p-rep',
          code: '6130007000040',
          name: 'Replace Batch Med',
          providerPrice: 200,
          stock: 5,
          batches: [{ id: 'b-old-exp', lot: 'OLD', expiry: '2026-01-01', qty: 5 }],
        },
        { logPurchase: false }
      );

      // Remove expired 5-unit batch and add fresh 5-unit batch in one edit -> logs +5 purchased
      const edit = controller.saveProductAtomic({
        id: 'p-rep',
        code: '6130007000040',
        name: 'Replace Batch Med',
        providerPrice: 200,
        stock: 5,
        batches: [{ id: 'b-new-fresh', lot: 'NEW', expiry: '2028-01-01', qty: 5 }],
      });
      expect(edit.ok).toBe(true);
      const purchases = db
        .prepare('SELECT qty, unit_cost, line_total, source FROM stock_purchases WHERE product_id = ?')
        .all('p-rep');
      expect(purchases).toEqual([
        { qty: 5, unit_cost: 200, line_total: 1000, source: 'edit_restock' },
      ]);
    });

    it('rejects negative numeric and stringified prices in saveProductAtomic()', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      expect(
        controller.saveProductAtomic({ code: 'NEG1', name: 'Bad', providerPrice: -10 }).errorCode
      ).toBe('INVALID_PRODUCT');
      expect(
        controller.saveProductAtomic({ code: 'NEG2', name: 'Bad', providerPrice: '-5' }).errorCode
      ).toBe('INVALID_PRODUCT');
      expect(
        controller.saveProductAtomic({ code: 'NEG3', name: 'Bad', providerPrice: 10, customPrice: '-1' }).errorCode
      ).toBe('INVALID_PRODUCT');
      expect(
        controller.saveProductAtomic({ code: 'NEG4', name: 'Bad', providerPrice: 10, purchasePrice: -2 }).errorCode
      ).toBe('INVALID_PRODUCT');
    });

    it('wipes sales, sale_items, stock_purchases, archive, and provider_mappings in clearAllData() while keeping Owner PIN', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      const db = controller.open();

      controller.saveProviderMappings([{ id: 'pm-1', name: 'Alpha', mapping: { code: '0' } }]);
      controller.saveProductAtomic({
        id: 'p-wipe',
        code: '6130007000050',
        name: 'Wipe Med',
        providerPrice: 150,
        stock: 5,
      });
      controller.completeSale({ items: [{ productId: 'p-wipe', qty: 1 }] });
      db.prepare(
        'INSERT INTO monthly_stats_archive (month, sales_count, sales_units, sales_total, purchases_count, purchases_units, purchases_total, archived_at) VALUES (?, 1, 1, 100, 1, 1, 50, ?)'
      ).run('2024-01', new Date().toISOString());

      controller.setOwnerPin({ newPin: '4321' });
      const cleared = controller.clearAllData();
      expect(cleared.ok).toBe(true);

      for (const tbl of [
        'sales',
        'sale_items',
        'stock_purchases',
        'monthly_stats_archive',
        'batches',
        'products',
        'scan_history',
        'provider_mappings',
      ]) {
        expect(db.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).get().cnt).toBe(0);
      }

      // Owner PIN remains intact and throwIfOwnerLocked includes OWNER_LOCKED marker
      controller.lockOwnerSession();
      expect(controller.getOwnerAuthStatus().hasPin).toBe(true);
      expect(controller.getOwnerAuthStatus().unlocked).toBe(false);
      expect(() => controller.saveProviderMappings([])).toThrow(/OWNER_LOCKED/);
    });
  });

  describe('Phase 8A-2 per-client Owner PIN sessions and stateRev', () => {
    it('isolates Owner PIN unlock state per clientId across runAsClient and getAllState()', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.setOwnerPin({ newPin: '2468' });
      controller.lockOwnerSession();

      expect(controller.unlockOwnerSession('2468', Date.now(), 'pc-1').ok).toBe(true);

      const pc1Res = controller.runAsClient('pc-1', () =>
        controller.saveProductAtomic(
          { id: 'p-pc1', code: '6130008000001', name: 'PC1 Med', providerPrice: 100, stock: 5 },
          { logPurchase: false }
        )
      );
      expect(pc1Res.ok).toBe(true);
      expect(pc1Res.state.ownerAuth.unlocked).toBe(true);

      const pc2Res = controller.runAsClient('pc-2', () =>
        controller.saveProductAtomic(
          { id: 'p-pc2', code: '6130008000002', name: 'PC2 Med', providerPrice: 100, stock: 5 },
          { logPurchase: false }
        )
      );
      expect(pc2Res.ok).toBe(false);
      expect(pc2Res.errorCode).toBe('OWNER_LOCKED');
      expect(pc2Res.ownerAuth.unlocked).toBe(false);
      expect(pc2Res.state.ownerAuth.unlocked).toBe(false);

      expect(controller.runAsClient('pc-1', () => controller.getAllState().ownerAuth.unlocked)).toBe(true);
      expect(controller.runAsClient('pc-2', () => controller.getAllState().ownerAuth.unlocked)).toBe(false);
    });

    it('tracks failed PIN attempts and 30s lockout strictly per clientId', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const t0 = Date.now();
      controller.setOwnerPin({ newPin: '1357' }, t0);
      controller.lockOwnerSession(t0);

      for (let i = 0; i < 4; i++) {
        expect(controller.unlockOwnerSession('0000', t0, 'pc-2').errorCode).toBe('INVALID_PIN');
      }
      const fifth = controller.unlockOwnerSession('0000', t0, 'pc-2');
      expect(fifth.errorCode).toBe('PIN_LOCKED_OUT');
      expect(fifth.retryAfterSec).toBe(30);

      // pc-1 is completely unaffected and unlocks immediately
      const pc1 = controller.unlockOwnerSession('1357', t0, 'pc-1');
      expect(pc1.ok).toBe(true);
      expect(pc1.ownerAuth.unlocked).toBe(true);
      expect(controller.getOwnerAuthStatus(t0, 'pc-2').lockoutRemainingSec).toBe(30);
    });

    it('maintains independent auto-lock timers per clientId', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const t0 = Date.now();
      controller.setOwnerPin({ newPin: '9753' }, t0);
      controller.setOwnerAutoLockMinutes(5, t0);
      controller.lockOwnerSession(t0);

      controller.unlockOwnerSession('9753', t0, 'pc-1');
      controller.unlockOwnerSession('9753', t0, 'pc-2');

      // pc-2 stays active at +3 minutes; pc-1 stays idle
      controller.touchOwnerActivity(t0 + 3 * 60_000, 'pc-2');

      // At +5 minutes: pc-1 auto-locks while pc-2 remains unlocked
      expect(controller.isOwnerUnlocked(t0 + 5 * 60_000, 'pc-1')).toBe(false);
      expect(controller.isOwnerUnlocked(t0 + 5 * 60_000, 'pc-2')).toBe(true);
    });

    it('revokes other clients on PIN change and isolates lockOwnerSession per clientId', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const t0 = Date.now();
      controller.setOwnerPin({ newPin: '1111' }, t0);
      controller.unlockOwnerSession('1111', t0, 'pc-1');
      controller.unlockOwnerSession('1111', t0, 'pc-2');

      const changed = controller.setOwnerPin({ currentPin: '1111', newPin: '2222' }, t0 + 1000, 'pc-1');
      expect(changed.ok).toBe(true);
      expect(controller.isOwnerUnlocked(t0 + 1000, 'pc-1')).toBe(true);
      expect(controller.isOwnerUnlocked(t0 + 1000, 'pc-2')).toBe(false);

      // Re-unlock pc-2 with new PIN, then lock pc-1 only -> pc-2 stays unlocked
      expect(controller.unlockOwnerSession('2222', t0 + 2000, 'pc-2').ok).toBe(true);
      controller.lockOwnerSession(t0 + 3000, 'pc-1');
      expect(controller.isOwnerUnlocked(t0 + 3000, 'pc-1')).toBe(false);
      expect(controller.isOwnerUnlocked(t0 + 3000, 'pc-2')).toBe(true);
    });

    it('rejects async functions in runAsClient and restores activeClientId after errors', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      controller.setOwnerPin({ newPin: '4444' });
      controller.lockOwnerSession();
      controller.unlockOwnerSession('4444', Date.now(), 'local');

      expect(() => controller.runAsClient('pc-async', async () => 42)).toThrow(
        'runAsClient only supports synchronous functions'
      );
      expect(controller.getOwnerAuthStatus().unlocked).toBe(true);

      expect(() =>
        controller.runAsClient('pc-err', () => {
          expect(controller.getOwnerAuthStatus().unlocked).toBe(false);
          throw new Error('boom');
        })
      ).toThrow('boom');
      // activeClientId must be restored to 'local'
      expect(controller.getOwnerAuthStatus().unlocked).toBe(true);
    });

    it('increments stateRev monotonically, fires onStateChange only on commits, and skips rejected/locked writes', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const events = [];
      const unsub = controller.onStateChange((ev) => events.push(ev));
      const rev0 = controller.getStateRev();

      // Valid product save -> rev + 1
      const pRes = controller.saveProductAtomic(
        {
          id: 'p-rev',
          code: '6130008000099',
          name: 'Rev Med',
          providerPrice: 100,
          stock: 5,
          batches: [{ id: 'b-rev', lot: 'L1', expiry: '2028-01-01', qty: 5 }],
        },
        { logPurchase: false }
      );
      expect(pRes.ok).toBe(true);
      expect(pRes.state.stateRev).toBe(rev0 + 1);

      // Valid sale -> rev + 2
      const sRes = controller.completeSale({ items: [{ productId: 'p-rev', qty: 2 }] });
      expect(sRes.ok).toBe(true);
      expect(sRes.state.stateRev).toBe(rev0 + 2);

      // Valid batch adjust -> rev + 3
      const bRes = controller.adjustBatchQtyAtomic('b-rev', 1);
      expect(bRes.ok).toBe(true);
      expect(bRes.state.stateRev).toBe(rev0 + 3);

      // Rejected writes must NOT increment stateRev or emit events
      const countAfterValid = events.length;
      expect(controller.saveProductAtomic({ code: '', name: '' }).ok).toBe(false);
      expect(controller.completeSale({ items: [{ productId: 'p-rev', qty: 99 }] }).ok).toBe(false);
      expect(controller.getStateRev()).toBe(rev0 + 3);
      expect(events).toHaveLength(countAfterValid);

      // Locked write must NOT increment stateRev or emit events (setOwnerPin emits 'auth')
      const pinRes = controller.setOwnerPin({ newPin: '8888' });
      expect(pinRes.ok).toBe(true);
      const revAfterPin = controller.getStateRev();
      controller.lockOwnerSession();
      const eventsBeforeLocked = events.length;
      expect(controller.saveProductAtomic({ code: 'X', name: 'X', providerPrice: 1 }).errorCode).toBe('OWNER_LOCKED');
      expect(controller.getStateRev()).toBe(revAfterPin);
      expect(events).toHaveLength(eventsBeforeLocked);

      // stateRev stays strictly monotonic across close() + open()
      controller.close();
      controller.open();
      expect(controller.getStateRev()).toBe(revAfterPin);

      // Unsubscribe stops further notifications
      unsub();
      const frozenLen = events.length;
      controller.notifyStateChange('external');
      expect(controller.getStateRev()).toBe(revAfterPin + 1);
      expect(events).toHaveLength(frozenLen);
    });
  });

  describe('Phase 9A-Fix duplicate barcode guard', () => {
    it('rejects creating a new product with a duplicate exact or EAN-13/GTIN-14 barcode without altering stateRev', () => {
      controller = createDatabaseController({ dbPath, isPackaged: true });
      controller.open();

      const first = controller.saveProductAtomic(
        {
          id: 'p-orig',
          code: '3401395376706',
          name: 'Bioderma Sensibio',
          providerPrice: 2500,
          stock: 4,
        },
        { logPurchase: false }
      );
      expect(first.ok).toBe(true);
      const revBefore = controller.getStateRev();

      // Exact duplicate (different id)
      const exactDup = controller.saveProductAtomic(
        {
          id: 'p-dup-exact',
          code: '3401395376706',
          name: 'Duplicate Exact',
          providerPrice: 1000,
          stock: 2,
        },
        { logPurchase: false }
      );
      expect(exactDup.ok).toBe(false);
      expect(exactDup.errorCode).toBe('DUPLICATE_CODE');
      expect(exactDup.existingProduct).toEqual({
        id: 'p-orig',
        name: 'Bioderma Sensibio',
        code: '3401395376706',
      });

      // EAN-13 vs GTIN-14 (leading zero) duplicate
      const gtinDup = controller.saveProductAtomic(
        {
          id: 'p-dup-gtin14',
          code: '03401395376706',
          name: 'Duplicate GTIN14',
          providerPrice: 1000,
          stock: 2,
        },
        { logPurchase: false }
      );
      expect(gtinDup.ok).toBe(false);
      expect(gtinDup.errorCode).toBe('DUPLICATE_CODE');
      expect(gtinDup.existingProduct.id).toBe('p-orig');

      expect(controller.listProducts()).toHaveLength(1);
      expect(controller.getStateRev()).toBe(revBefore);

      // Updating the existing product with its own id and code still succeeds
      const editOk = controller.saveProductAtomic(
        {
          id: 'p-orig',
          code: '3401395376706',
          name: 'Bioderma Sensibio Updated',
          providerPrice: 2600,
          stock: 4,
        },
        { logPurchase: false }
      );
      expect(editOk.ok).toBe(true);
      expect(controller.listProducts()).toHaveLength(1);
      expect(controller.listProducts()[0].name).toBe('Bioderma Sensibio Updated');
    });
  });
});
