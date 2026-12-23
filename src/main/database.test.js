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
});
