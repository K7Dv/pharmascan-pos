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

    controller.createSale(
      { id: 's-1', paymentMethod: 'cash', deductStock: true },
      [{ productId: 'p-1', batchId: 'b-1', code: '03400930000124', name: 'Augmentin Renamed', qty: 2, unitPrice: 1120 }]
    );
    expect(controller.listProducts().find((p) => p.id === 'p-1').stock).toBe(26);
    expect(controller.listBatches().find((b) => b.id === 'b-1').qty).toBe(16);

    controller.saveScanHistory([
      { id: 'sh-1', productId: 'p-1', name: 'Augmentin Renamed', code: '03400930000124', format: 'GS1 DataMatrix', price: 1120, timestamp: '14:00' },
    ]);

    controller.deleteProduct('p-1');
    expect(controller.listBatches().filter((b) => b.productId === 'p-1')).toHaveLength(0);
    expect(controller.listSales()[0].items[0].productId).toBeNull();
    expect(controller.listScanHistory()[0].productId).toBeNull();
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

    // Sale logged in scan_history
    const history = controller.listScanHistory();
    expect(history[0].format).toBe('Sale');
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
});
