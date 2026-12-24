import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, SEED_BATCHES, SEED_PRODUCTS } from './seedData.js';

const RESERVED_INITIALIZED = '_initialized';
const RESERVED_IS_DEMO = '_is_demo_data';
const RESERVED_LAST_AUTO_BACKUP = '_last_auto_backup_date';
const RESERVED_KEYS = new Set([RESERVED_INITIALIZED, RESERVED_IS_DEMO, RESERVED_LAST_AUTO_BACKUP]);

const ALLOWED_TABLES = new Set(['products', 'batches', 'provider_mappings', 'scan_history']);

function safeParseJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function toNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeStringArray(value) {
  if (Array.isArray(value)) {
    return value.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(/[,|]/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function deriveAltCodes(code, explicitAltCodes) {
  const set = new Set(Array.isArray(explicitAltCodes) ? explicitAltCodes.map((c) => String(c).trim()).filter(Boolean) : []);
  const clean = String(code || '').trim();
  if (/^\d{14}$/.test(clean) && clean.startsWith('0')) set.add(clean.slice(1));
  if (/^\d{13}$/.test(clean)) set.add(`0${clean}`);
  if (/^\d{12}$/.test(clean)) {
    set.add(`0${clean}`);
    set.add(`00${clean}`);
  }
  set.delete(clean);
  return Array.from(set);
}

function inferCodeFormat(code) {
  const clean = String(code || '').trim().replace(/^(\]d2|\]Q3|\]E0|\]C1|\]d1)/i, '');
  if (/^\(01\)\d{14}/.test(clean) || (/^01\d{14}/.test(clean) && clean.length > 16)) return 'GS1 DataMatrix';
  if (/^\d{13}$/.test(clean)) return 'EAN-13';
  if (/^\d{8}$/.test(clean)) return 'EAN-8';
  if (/^\d{12}$/.test(clean)) return 'UPC-A';
  if (/[-_:/]/.test(clean) || /[A-Za-z]/.test(clean)) return 'QR Code';
  return 'Code 128';
}

function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // SQLite may already have aborted the transaction
    }
    throw err;
  }
}

function deleteMissingIds(db, table, keepIds) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unsupported table: ${table}`);
  }
  if (keepIds.size === 0) {
    db.exec(`DELETE FROM ${table}`);
    return;
  }
  const rows = db.prepare(`SELECT id FROM ${table}`).all();
  const toDelete = rows.map((r) => r.id).filter((id) => !keepIds.has(id));
  const chunkSize = 500;
  for (let i = 0; i < toDelete.length; i += chunkSize) {
    const chunk = toDelete.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    db.prepare(`DELETE FROM ${table} WHERE id IN (${placeholders})`).run(...chunk);
  }
}

function setSettingRaw(db, key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, JSON.stringify(value));
}

function getSettingRaw(db, key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  return safeParseJson(row.value, fallback);
}

function markInitialized(db) {
  setSettingRaw(db, RESERVED_INITIALIZED, true);
}

function mapProductRow(row) {
  return {
    id: row.id,
    code: row.code,
    altCodes: safeParseJson(row.alt_codes, []),
    format: row.format,
    name: row.name,
    dci: row.dci || '',
    brand: row.brand || '',
    tags: safeParseJson(row.tags, []),
    purchasePrice: row.purchase_price === null || row.purchase_price === undefined ? null : Number(row.purchase_price),
    providerPrice: Number(row.provider_price || 0),
    customPrice: row.custom_price === null || row.custom_price === undefined ? null : Number(row.custom_price),
    stock: Number(row.stock || 0),
    source: row.source || 'manual',
    notes: row.notes || '',
    updatedAt: row.updated_at || '',
  };
}

function mapBatchRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    lot: row.lot || '',
    expiry: row.expiry_date || '',
    serial: row.serial || '',
    qty: Number(row.qty || 0),
  };
}

function mapProviderMappingRow(row) {
  return {
    id: row.id,
    name: row.name,
    mapping: safeParseJson(row.mapping, {}),
  };
}

function mapScanHistoryRow(row) {
  return {
    id: row.id,
    productId: row.product_id ?? null,
    name: row.name,
    code: row.code,
    format: row.format,
    price: Number(row.price || 0),
    timestamp: row.timestamp,
  };
}

function hasCustomOverride(product) {
  return (
    product.customPrice !== null &&
    product.customPrice !== undefined &&
    Number(product.customPrice) !== Number(product.providerPrice)
  );
}

function ensureSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS products (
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

    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      lot TEXT NOT NULL DEFAULT '',
      expiry_date TEXT NOT NULL DEFAULT '',
      serial TEXT NOT NULL DEFAULT '',
      qty REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS provider_mappings (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mapping TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      total REAL NOT NULL DEFAULT 0,
      cash_given REAL,
      change_due REAL,
      payment_method TEXT NOT NULL DEFAULT 'cash',
      note TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS sale_items (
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
      FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS scan_history (
      id TEXT PRIMARY KEY,
      product_id TEXT,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      format TEXT NOT NULL,
      price REAL NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL,
      scanned_at INTEGER NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_code ON products(code);
    CREATE INDEX IF NOT EXISTS idx_products_dci ON products(dci);
    CREATE INDEX IF NOT EXISTS idx_batches_expiry_date ON batches(expiry_date);
    CREATE INDEX IF NOT EXISTS idx_batches_product_id ON batches(product_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
  `);

  // Idempotent migration for existing databases created before Stage 2
  const saleCols = new Set(db.prepare('PRAGMA table_info(sales);').all().map((c) => c.name));
  if (!saleCols.has('cash_given')) {
    db.exec('ALTER TABLE sales ADD COLUMN cash_given REAL;');
  }
  if (!saleCols.has('change_due')) {
    db.exec('ALTER TABLE sales ADD COLUMN change_due REAL;');
  }
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDatabaseController({ dbPath, isPackaged = true }) {
  let db = null;

  function open() {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
    ensureSchema(db);
    seedIfEligible();
    return db;
  }

  function getDb() {
    if (!db) {
      throw new Error('Database is not open');
    }
    return db;
  }

  function close() {
    if (db) {
      db.close();
      db = null;
    }
  }

  function seedIfEligible() {
    const initialized = getSettingRaw(db, RESERVED_INITIALIZED, false);
    const productCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt || 0);
    if (!initialized && productCount === 0) {
      withTransaction(db, () => {
        for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
          if (getSettingRaw(db, k, null) === null) {
            setSettingRaw(db, k, v);
          }
        }
        if (!isPackaged) {
          saveProductsInternal(SEED_PRODUCTS);
          saveBatchesInternal(SEED_BATCHES);
          setSettingRaw(db, RESERVED_IS_DEMO, true);
        } else {
          setSettingRaw(db, RESERVED_IS_DEMO, false);
        }
        markInitialized(db);
      });
    }
  }

  function upsertProductStmt() {
    return db.prepare(`
      INSERT INTO products (
        id, code, alt_codes, format, name, dci, brand, tags,
        purchase_price, provider_price, custom_price, stock, source, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        code = excluded.code,
        alt_codes = excluded.alt_codes,
        format = excluded.format,
        name = excluded.name,
        dci = excluded.dci,
        brand = excluded.brand,
        tags = excluded.tags,
        purchase_price = excluded.purchase_price,
        provider_price = excluded.provider_price,
        custom_price = excluded.custom_price,
        stock = excluded.stock,
        source = excluded.source,
        notes = excluded.notes,
        updated_at = excluded.updated_at
    `);
  }

  function saveProductsInternal(items) {
    const stmt = upsertProductStmt();
    const keepIds = new Set();
    for (const raw of items) {
      const id = String(raw.id || makeId('p'));
      keepIds.add(id);
      stmt.run(
        id,
        String(raw.code || '').trim(),
        JSON.stringify(Array.isArray(raw.altCodes) ? raw.altCodes : []),
        String(raw.format || 'Manual'),
        String(raw.name || '').trim(),
        String(raw.dci || '').trim(),
        String(raw.brand || '').trim(),
        JSON.stringify(normalizeStringArray(raw.tags)),
        toNullableNumber(raw.purchasePrice),
        toFiniteNumber(raw.providerPrice, 0),
        toNullableNumber(raw.customPrice),
        toFiniteNumber(raw.stock, 0),
        String(raw.source || 'manual'),
        String(raw.notes || ''),
        String(raw.updatedAt || new Date().toISOString())
      );
    }
    deleteMissingIds(db, 'products', keepIds);
    markInitialized(db);
  }

  function saveBatchesInternal(items) {
    const stmt = db.prepare(`
      INSERT INTO batches (id, product_id, lot, expiry_date, serial, qty)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        product_id = excluded.product_id,
        lot = excluded.lot,
        expiry_date = excluded.expiry_date,
        serial = excluded.serial,
        qty = excluded.qty
    `);
    const keepIds = new Set();
    for (const raw of items) {
      const id = String(raw.id || makeId('b'));
      keepIds.add(id);
      stmt.run(
        id,
        String(raw.productId || ''),
        String(raw.lot || '').trim(),
        String(raw.expiry ?? raw.expiryDate ?? '').trim(),
        String(raw.serial || '').trim(),
        toFiniteNumber(raw.qty, 0)
      );
    }
    deleteMissingIds(db, 'batches', keepIds);
    markInitialized(db);
  }

  function listProducts() {
    return getDb()
      .prepare('SELECT * FROM products ORDER BY rowid ASC')
      .all()
      .map(mapProductRow);
  }

  function saveProducts(items) {
    if (!Array.isArray(items)) throw new TypeError('Products payload must be an array');
    withTransaction(getDb(), () => saveProductsInternal(items));
    return listProducts();
  }

  function upsertProduct(product) {
    if (!product || typeof product !== 'object') throw new TypeError('Product must be an object');
    const id = String(product.id || makeId('p'));
    withTransaction(getDb(), () => {
      upsertProductStmt().run(
        id,
        String(product.code || '').trim(),
        JSON.stringify(Array.isArray(product.altCodes) ? product.altCodes : deriveAltCodes(product.code)),
        String(product.format || inferCodeFormat(product.code)),
        String(product.name || '').trim(),
        String(product.dci || '').trim(),
        String(product.brand || '').trim(),
        JSON.stringify(normalizeStringArray(product.tags)),
        toNullableNumber(product.purchasePrice),
        toFiniteNumber(product.providerPrice, 0),
        toNullableNumber(product.customPrice),
        toFiniteNumber(product.stock, 0),
        String(product.source || 'manual'),
        String(product.notes || ''),
        String(product.updatedAt || new Date().toISOString())
      );
      markInitialized(db);
    });
    const row = getDb().prepare('SELECT * FROM products WHERE id = ?').get(id);
    return row ? mapProductRow(row) : null;
  }

  function deleteProduct(id) {
    const cleanId = String(id || '');
    const info = withTransaction(getDb(), () => {
      markInitialized(db);
      return db.prepare('DELETE FROM products WHERE id = ?').run(cleanId);
    });
    return { deleted: info.changes > 0 };
  }

  function listBatches() {
    return getDb()
      .prepare('SELECT * FROM batches ORDER BY rowid ASC')
      .all()
      .map(mapBatchRow);
  }

  function saveBatches(items) {
    if (!Array.isArray(items)) throw new TypeError('Batches payload must be an array');
    withTransaction(getDb(), () => saveBatchesInternal(items));
    return listBatches();
  }

  function listProviderMappings() {
    return getDb()
      .prepare('SELECT * FROM provider_mappings ORDER BY rowid ASC')
      .all()
      .map(mapProviderMappingRow);
  }

  function saveProviderMappings(items) {
    if (!Array.isArray(items)) throw new TypeError('Provider mappings payload must be an array');
    withTransaction(getDb(), () => {
      const stmt = db.prepare(`
        INSERT INTO provider_mappings (id, name, mapping)
        VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          mapping = excluded.mapping
      `);
      const keepIds = new Set();
      for (const raw of items) {
        const id = String(raw.id || makeId('pm'));
        keepIds.add(id);
        stmt.run(id, String(raw.name || '').trim(), JSON.stringify(raw.mapping || {}));
      }
      deleteMissingIds(db, 'provider_mappings', keepIds);
      markInitialized(db);
    });
    return listProviderMappings();
  }

  function listScanHistory() {
    return getDb()
      .prepare('SELECT * FROM scan_history ORDER BY scanned_at DESC, rowid ASC')
      .all()
      .map(mapScanHistoryRow);
  }

  function saveScanHistory(items) {
    if (!Array.isArray(items)) throw new TypeError('Scan history payload must be an array');
    withTransaction(getDb(), () => {
      const productExistsStmt = db.prepare('SELECT 1 FROM products WHERE id = ?');
      const upsertStmt = db.prepare(`
        INSERT INTO scan_history (id, product_id, name, code, format, price, timestamp, scanned_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          product_id = excluded.product_id,
          name = excluded.name,
          code = excluded.code,
          format = excluded.format,
          price = excluded.price,
          timestamp = excluded.timestamp,
          scanned_at = excluded.scanned_at
      `);
      const keepIds = new Set();
      const baseTime = Date.now();
      items.forEach((raw, idx) => {
        const id = String(raw.id || makeId('sh'));
        keepIds.add(id);
        const candidatePid = raw.productId ? String(raw.productId) : null;
        const validPid = candidatePid && productExistsStmt.get(candidatePid) ? candidatePid : null;
        upsertStmt.run(
          id,
          validPid,
          String(raw.name || ''),
          String(raw.code || ''),
          String(raw.format || 'Unknown'),
          toFiniteNumber(raw.price, 0),
          String(raw.timestamp || ''),
          Number.isFinite(Number(raw.scannedAt)) ? Number(raw.scannedAt) : baseTime - idx
        );
      });
      deleteMissingIds(db, 'scan_history', keepIds);
      markInitialized(db);
    });
    return listScanHistory();
  }

  function listSales(limit = null) {
    const database = getDb();
    const hasLimit = Number.isInteger(Number(limit)) && Number(limit) > 0;
    const salesRows = hasLimit
      ? database.prepare('SELECT * FROM sales ORDER BY created_at DESC, rowid DESC LIMIT ?').all(Number(limit))
      : database.prepare('SELECT * FROM sales ORDER BY created_at DESC, rowid DESC').all();
    const itemsStmt = database.prepare('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY rowid ASC');
    return salesRows.map((s) => ({
      id: s.id,
      createdAt: s.created_at,
      total: Number(s.total || 0),
      totalAmount: Number(s.total || 0),
      cashGiven: s.cash_given === null || s.cash_given === undefined ? null : Number(s.cash_given),
      changeDue: s.change_due === null || s.change_due === undefined ? null : Number(s.change_due),
      paymentMethod: s.payment_method || 'cash',
      note: s.note || '',
      items: itemsStmt.all(s.id).map((it) => ({
        id: it.id,
        saleId: it.sale_id,
        productId: it.product_id,
        batchId: it.batch_id,
        code: it.code,
        name: it.name,
        qty: Number(it.qty || 0),
        unitPrice: Number(it.unit_price || 0),
        lineTotal: Number(it.line_total || 0),
      })),
    }));
  }

  function completeSale(payload = {}) {
    const { items, totalAmount, cashGiven, changeDue, paymentMethod = 'cash', note = '' } = payload || {};
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Sale must include at least one item');
    }

    const saleId = makeId('sale');
    const now = new Date();
    const createdAt = now.toISOString();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    withTransaction(getDb(), () => {
      const productExistsStmt = db.prepare('SELECT id FROM products WHERE id = ?');
      const fefoBatchesStmt = db.prepare(`
        SELECT id, qty, expiry_date
        FROM batches
        WHERE product_id = ? AND qty > 0
        ORDER BY
          CASE WHEN expiry_date IS NULL OR TRIM(expiry_date) = '' THEN 1 ELSE 0 END ASC,
          expiry_date ASC,
          rowid ASC
      `);
      const decBatchStmt = db.prepare('UPDATE batches SET qty = MAX(0, qty - ?) WHERE id = ?');
      const decProductStmt = db.prepare('UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?');
      const insertItemStmt = db.prepare(`
        INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const normalizedItems = items.map((raw) => {
        const qty = toFiniteNumber(raw.qty ?? raw.quantity, 0);
        if (qty <= 0) {
          throw new Error('Sale item quantity must be greater than zero');
        }
        const unitPrice = toFiniteNumber(raw.unitPrice, 0);
        const candidatePid = raw.productId ? String(raw.productId) : null;
        const validPid = candidatePid && productExistsStmt.get(candidatePid) ? candidatePid : null;
        return {
          id: makeId('si'),
          productId: validPid,
          code: String(raw.code || ''),
          name: String(raw.name ?? raw.productName ?? ''),
          qty,
          unitPrice,
          lineTotal: toFiniteNumber(raw.lineTotal, qty * unitPrice),
        };
      });

      const computedTotal = normalizedItems.reduce((sum, it) => sum + it.lineTotal, 0);
      const total = totalAmount !== undefined && totalAmount !== null && Number.isFinite(Number(totalAmount))
        ? Number(totalAmount)
        : computedTotal;
      const cashGivenVal = toNullableNumber(cashGiven);
      const changeDueVal = changeDue !== undefined && changeDue !== null && changeDue !== ''
        ? toNullableNumber(changeDue)
        : (cashGivenVal !== null ? Math.max(0, cashGivenVal - total) : null);

      db.prepare(`
        INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(saleId, createdAt, total, cashGivenVal, changeDueVal, String(paymentMethod || 'cash'), String(note || ''));

      for (const it of normalizedItems) {
        let firstBatchId = null;
        if (it.productId) {
          const batches = fefoBatchesStmt.all(it.productId);
          let remaining = it.qty;
          for (const batch of batches) {
            if (remaining <= 0) break;
            const take = Math.min(remaining, Number(batch.qty || 0));
            if (take <= 0) continue;
            if (!firstBatchId) firstBatchId = batch.id;
            decBatchStmt.run(take, batch.id);
            remaining -= take;
          }
          decProductStmt.run(it.qty, createdAt, it.productId);
        }
        insertItemStmt.run(it.id, saleId, it.productId, firstBatchId, it.code, it.name, it.qty, it.unitPrice, it.lineTotal);
      }

      const totalUnits = normalizedItems.reduce((sum, it) => sum + it.qty, 0);
      const label = `Sale (${totalUnits} ${totalUnits === 1 ? 'item' : 'items'})`;
      db.prepare(`
        INSERT INTO scan_history (id, product_id, name, code, format, price, timestamp, scanned_at)
        VALUES (?, NULL, ?, ?, 'Sale', ?, ?, ?)
      `).run(makeId('sh-sale'), label, saleId, total, hhmm, now.getTime());

      markInitialized(db);
    });

    return {
      sale: listSales(1)[0] || null,
      state: getAllState(),
    };
  }

  function createSale(sale, items = []) {
    if (!sale || typeof sale !== 'object') throw new TypeError('Sale payload must be an object');
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Sale must include at least one item');
    }
    const saleId = String(sale.id || makeId('sale'));
    const createdAt = String(sale.createdAt || new Date().toISOString());

    withTransaction(getDb(), () => {
      const normalizedItems = items.map((it) => {
        const qty = toFiniteNumber(it.qty, 1);
        const unitPrice = toFiniteNumber(it.unitPrice, 0);
        return {
          id: String(it.id || makeId('si')),
          productId: it.productId ? String(it.productId) : null,
          batchId: it.batchId ? String(it.batchId) : null,
          code: String(it.code || ''),
          name: String(it.name || ''),
          qty,
          unitPrice,
          lineTotal: toFiniteNumber(it.lineTotal, qty * unitPrice),
        };
      });
      const computedTotal = normalizedItems.reduce((sum, it) => sum + it.lineTotal, 0);
      const total = sale.total !== undefined ? toFiniteNumber(sale.total, computedTotal) : computedTotal;

      db.prepare(`
        INSERT INTO sales (id, created_at, total, payment_method, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(saleId, createdAt, total, String(sale.paymentMethod || 'cash'), String(sale.note || ''));

      const insertItemStmt = db.prepare(`
        INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const decProductStmt = db.prepare(`
        UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ?
      `);
      const decBatchStmt = db.prepare(`
        UPDATE batches SET qty = MAX(0, qty - ?) WHERE id = ?
      `);

      for (const it of normalizedItems) {
        insertItemStmt.run(it.id, saleId, it.productId, it.batchId, it.code, it.name, it.qty, it.unitPrice, it.lineTotal);
        if (sale.deductStock !== false) {
          if (it.productId) decProductStmt.run(it.qty, createdAt, it.productId);
          if (it.batchId) decBatchStmt.run(it.qty, it.batchId);
        }
      }
      markInitialized(db);
    });

    return listSales().find((s) => s.id === saleId) || null;
  }

  function getSettings() {
    const rows = getDb().prepare('SELECT key, value FROM settings').all();
    const merged = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (RESERVED_KEYS.has(r.key)) continue;
      merged[r.key] = safeParseJson(r.value, merged[r.key]);
    }
    return merged;
  }

  function saveSettings(settings) {
    if (!settings || typeof settings !== 'object') throw new TypeError('Settings must be an object');
    withTransaction(getDb(), () => {
      for (const [key, value] of Object.entries(settings)) {
        if (RESERVED_KEYS.has(key)) continue;
        setSettingRaw(db, key, value);
      }
      markInitialized(db);
    });
    return getSettings();
  }

  function getDemoFlag() {
    return Boolean(getSettingRaw(getDb(), RESERVED_IS_DEMO, false));
  }

  function setDemoFlag(isDemoData) {
    withTransaction(getDb(), () => {
      setSettingRaw(db, RESERVED_IS_DEMO, Boolean(isDemoData));
      markInitialized(db);
    });
    return Boolean(isDemoData);
  }

  function getLastAutoBackupDate() {
    return getSettingRaw(getDb(), RESERVED_LAST_AUTO_BACKUP, '');
  }

  function setLastAutoBackupDate(dateStr) {
    setSettingRaw(getDb(), RESERVED_LAST_AUTO_BACKUP, String(dateStr || ''));
  }

  /**
   * Atomic CSV/Excel import upsert.
   * Strictly preserves existing custom_price, manual tags, and notes on updates.
   */
  function importProductsUpsert(rows, options = {}) {
    if (!Array.isArray(rows)) throw new TypeError('Import rows must be an array');
    const updateExistingNames = Boolean(options.updateExistingNames);
    const nowIso = new Date().toISOString();

    let newCount = 0;
    let updateCount = 0;
    let customPreserved = 0;
    let invalidCount = 0;

    withTransaction(getDb(), () => {
      const existingProducts = listProducts();
      const byCode = new Map();
      const indexProduct = (prod) => {
        byCode.set(prod.code.toLowerCase(), prod);
        for (const alt of prod.altCodes || []) {
          if (alt) byCode.set(String(alt).toLowerCase(), prod);
        }
      };
      existingProducts.forEach(indexProduct);

      const updateExistingStmt = db.prepare(`
        UPDATE products
        SET provider_price = ?,
            purchase_price = COALESCE(?, purchase_price),
            dci = CASE WHEN ? != '' THEN ? ELSE dci END,
            name = CASE WHEN ? = 1 THEN ? ELSE name END,
            updated_at = ?
        WHERE id = ?
      `);

      const insertNewStmt = db.prepare(`
        INSERT INTO products (
          id, code, alt_codes, format, name, dci, brand, tags,
          purchase_price, provider_price, custom_price, stock, source, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'provider', ?, ?)
      `);

      const findBatchByLotStmt = db.prepare(`
        SELECT id FROM batches WHERE product_id = ? AND lot = ? LIMIT 1
      `);
      const findBatchEmptyLotStmt = db.prepare(`
        SELECT id FROM batches WHERE product_id = ? AND lot = '' AND expiry_date = ? LIMIT 1
      `);
      const insertBatchStmt = db.prepare(`
        INSERT INTO batches (id, product_id, lot, expiry_date, serial, qty)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const raw of rows) {
        const code = String(raw?.code || '').trim();
        const name = String(raw?.name || '').trim();
        const rawPrice = raw?.providerPrice ?? raw?.price;
        const providerPrice =
          typeof rawPrice === 'string'
            ? Number(rawPrice.replace(',', '.').trim())
            : Number(rawPrice);

        if (!code || !name || !Number.isFinite(providerPrice)) {
          invalidCount++;
          continue;
        }

        const rawPurchase = raw?.purchasePrice;
        const purchasePrice =
          rawPurchase === null || rawPurchase === undefined || rawPurchase === ''
            ? null
            : Number(String(rawPurchase).replace(',', '.').trim());
        const validPurchasePrice = purchasePrice !== null && Number.isFinite(purchasePrice) ? purchasePrice : null;

        const dci = String(raw?.dci || '').trim();
        const brand = String(raw?.brand || '').trim();
        const tags = normalizeStringArray(raw?.tags);
        const lot = String(raw?.lot || '').trim();
        const expiryDate = String(raw?.expiry ?? raw?.expiryDate ?? '').trim();
        const serial = String(raw?.serial || '').trim();
        const stockVal = toFiniteNumber(
          typeof raw?.stock === 'string' ? raw.stock.replace(',', '.').trim() : raw?.stock,
          0
        );
        const notes = String(raw?.notes || '').trim();

        const altCodes = deriveAltCodes(code, raw?.altCodes);
        let targetProduct = byCode.get(code.toLowerCase());
        if (!targetProduct) {
          for (const alt of altCodes) {
            targetProduct = byCode.get(alt.toLowerCase());
            if (targetProduct) break;
          }
        }

        if (targetProduct) {
          updateExistingStmt.run(
            providerPrice,
            validPurchasePrice,
            dci,
            dci,
            updateExistingNames ? 1 : 0,
            name,
            nowIso,
            targetProduct.id
          );
          if (hasCustomOverride(targetProduct)) customPreserved++;
          else updateCount++;

          targetProduct = {
            ...targetProduct,
            providerPrice,
            purchasePrice: validPurchasePrice ?? targetProduct.purchasePrice,
            dci: dci || targetProduct.dci,
            name: updateExistingNames ? name : targetProduct.name,
            updatedAt: nowIso,
          };
          indexProduct(targetProduct);
        } else {
          const newId = makeId('p-imp');
          const format = String(raw?.format || inferCodeFormat(code));
          insertNewStmt.run(
            newId,
            code,
            JSON.stringify(altCodes),
            format,
            name,
            dci,
            brand,
            JSON.stringify(tags),
            validPurchasePrice,
            providerPrice,
            stockVal,
            notes,
            nowIso
          );
          targetProduct = {
            id: newId,
            code,
            altCodes,
            format,
            name,
            dci,
            brand,
            tags,
            purchasePrice: validPurchasePrice,
            providerPrice,
            customPrice: null,
            stock: stockVal,
            source: 'provider',
            notes,
            updatedAt: nowIso,
          };
          indexProduct(targetProduct);
          newCount++;
        }

        if (lot || expiryDate) {
          const existingBatch = lot
            ? findBatchByLotStmt.get(targetProduct.id, lot)
            : findBatchEmptyLotStmt.get(targetProduct.id, expiryDate);
          if (!existingBatch) {
            insertBatchStmt.run(makeId('b-imp'), targetProduct.id, lot, expiryDate, serial, stockVal);
          }
        }
      }

      setSettingRaw(db, RESERVED_IS_DEMO, false);
      markInitialized(db);
    });

    return {
      newCount,
      updateCount,
      customPreserved,
      invalidCount,
      state: getAllState(),
    };
  }

  function getAllState() {
    return {
      products: listProducts(),
      batches: listBatches(),
      providerMappings: listProviderMappings(),
      scanHistory: listScanHistory(),
      sales: listSales(),
      settings: getSettings(),
      isDemoData: getDemoFlag(),
    };
  }

  return {
    dbPath,
    open,
    getDb,
    close,
    getAllState,
    listProducts,
    saveProducts,
    upsertProduct,
    deleteProduct,
    listBatches,
    saveBatches,
    listProviderMappings,
    saveProviderMappings,
    listScanHistory,
    saveScanHistory,
    listSales,
    createSale,
    completeSale,
    getSettings,
    saveSettings,
    getDemoFlag,
    setDemoFlag,
    getLastAutoBackupDate,
    setLastAutoBackupDate,
    importProductsUpsert,
  };
}
