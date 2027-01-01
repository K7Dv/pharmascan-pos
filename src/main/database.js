import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, SEED_BATCHES, SEED_PRODUCTS } from './seedData.js';

const RESERVED_INITIALIZED = '_initialized';
const RESERVED_IS_DEMO = '_is_demo_data';
const RESERVED_LAST_AUTO_BACKUP = '_last_auto_backup_date';
const RESERVED_OWNER_PIN_HASH = '_owner_pin_hash';
const RESERVED_OWNER_PIN_SALT = '_owner_pin_salt';
const RESERVED_OWNER_AUTO_LOCK_MIN = '_owner_auto_lock_minutes';
const RESERVED_LAST_PRUNE_AT = '_last_prune_at';
const RESERVED_KEYS = new Set([
  RESERVED_INITIALIZED,
  RESERVED_IS_DEMO,
  RESERVED_LAST_AUTO_BACKUP,
  RESERVED_OWNER_PIN_HASH,
  RESERVED_OWNER_PIN_SALT,
  RESERVED_OWNER_AUTO_LOCK_MIN,
  RESERVED_LAST_PRUNE_AT,
]);

const EMPLOYEE_SAFE_SETTINGS = new Set(['audioEnabled']);
const DEFAULT_OWNER_AUTO_LOCK_MINUTES = 10;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30_000;

function isValidPinFormat(pin) {
  return typeof pin === 'string' && /^\d{4,6}$/.test(pin.trim());
}

function hashPin(pin, saltHex = randomBytes(16).toString('hex')) {
  const hash = scryptSync(pin.trim(), saltHex, 64).toString('hex');
  return { salt: saltHex, hash };
}

function verifyPinHash(pin, saltHex, expectedHashHex) {
  if (typeof pin !== 'string' || !saltHex || !expectedHashHex) return false;
  const trimmed = pin.trim();
  if (!trimmed) return false;
  try {
    const derived = scryptSync(trimmed, String(saltHex), 64);
    const expected = Buffer.from(String(expectedHashHex), 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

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

function clampStockInt(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

function roundMoney(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function isExpiryDateExpired(expiryStr, todayStamp) {
  const clean = String(expiryStr || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) && clean < todayStamp;
}

function parseNumericImportValue(value) {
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

function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatLocalDateStamp(date = new Date()) {
  return formatLocalDate(date);
}

function formatLocalYearMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function subtractLocalMonths(baseDate, months) {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const day = baseDate.getDate();
  const targetFirst = new Date(year, month - months, 1, 0, 0, 0, 0);
  const lastDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
  return new Date(targetFirst.getFullYear(), targetFirst.getMonth(), Math.min(day, lastDay), 0, 0, 0, 0);
}

function resolvePurchaseUnitCost(productLike, explicitUnitCost = null) {
  const parseNonNeg = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    return roundMoney(num);
  };
  const explicit = parseNonNeg(explicitUnitCost);
  if (explicit !== null) return explicit;
  const purchase = parseNonNeg(productLike?.purchasePrice ?? productLike?.purchase_price);
  if (purchase !== null) return purchase;
  const provider = parseNonNeg(productLike?.providerPrice ?? productLike?.provider_price);
  if (provider !== null) return provider;
  return 0;
}

function insertStockPurchaseInternal(database, { productId, code, name, qty, unitCost, source, note = '', createdAt }) {
  const cleanQty = clampStockInt(qty);
  if (cleanQty <= 0) return null;
  const cleanCost = roundMoney(Math.max(0, toFiniteNumber(unitCost, 0)));
  const lineTotal = roundMoney(cleanQty * cleanCost);
  const id = makeId('sp');
  database.prepare(`
    INSERT INTO stock_purchases (id, created_at, product_id, code, name, qty, unit_cost, line_total, source, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(createdAt || new Date().toISOString()),
    productId ? String(productId) : null,
    String(code || '').trim(),
    String(name || '').trim(),
    cleanQty,
    cleanCost,
    lineTotal,
    String(source || 'manual'),
    String(note || '')
  );
  return { id, qty: cleanQty, unitCost: cleanCost, lineTotal };
}

function pruneScanHistoryInternal(database) {
  const nonSaleRes = database
    .prepare(`
      DELETE FROM scan_history
      WHERE format != 'Sale'
        AND id NOT IN (
          SELECT id FROM scan_history
          WHERE format != 'Sale'
          ORDER BY scanned_at DESC, rowid DESC
          LIMIT 50
        )
    `)
    .run();
  const saleRes = database
    .prepare(`
      DELETE FROM scan_history
      WHERE format = 'Sale'
        AND id NOT IN (
          SELECT id FROM scan_history
          WHERE format = 'Sale'
          ORDER BY scanned_at DESC, rowid DESC
          LIMIT 50
        )
    `)
    .run();
  return Number(nonSaleRes.changes || 0) + Number(saleRes.changes || 0);
}

function safeStatFileSize(filePath) {
  try {
    return Number(fs.statSync(filePath).size || 0);
  } catch {
    return 0;
  }
}

function parseImportRow(raw) {
  const code = String(raw?.code || '').trim();
  const name = String(raw?.name || '').trim();
  const providerPrice = parseNumericImportValue(raw?.providerPrice ?? raw?.price);
  if (!code || !name || !Number.isFinite(providerPrice)) {
    return { valid: false };
  }
  const parsedPurchase = parseNumericImportValue(raw?.purchasePrice);
  const purchasePrice = Number.isFinite(parsedPurchase) ? parsedPurchase : null;
  const parsedStock = parseNumericImportValue(raw?.stock);
  const stockVal = Number.isFinite(parsedStock) ? clampStockInt(parsedStock) : 0;
  return {
    valid: true,
    code,
    name,
    providerPrice,
    purchasePrice,
    dci: String(raw?.dci || '').trim(),
    brand: String(raw?.brand || '').trim(),
    tags: normalizeStringArray(raw?.tags),
    lot: String(raw?.lot || '').trim(),
    expiryDate: String(raw?.expiry ?? raw?.expiryDate ?? '').trim(),
    serial: String(raw?.serial || '').trim(),
    stockVal,
    notes: String(raw?.notes || '').trim(),
    altCodes: deriveAltCodes(code, raw?.altCodes),
    format: String(raw?.format || inferCodeFormat(code)),
  };
}

const FEFO_ORDER_SQL = `
  CASE WHEN expiry_date IS NULL OR TRIM(expiry_date) = '' THEN 1 ELSE 0 END ASC,
  expiry_date ASC,
  rowid ASC
`;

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

    CREATE TABLE IF NOT EXISTS stock_purchases (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      product_id TEXT,
      code TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 0,
      unit_cost REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS monthly_stats_archive (
      month TEXT PRIMARY KEY,
      sales_count INTEGER NOT NULL DEFAULT 0,
      sales_units REAL NOT NULL DEFAULT 0,
      sales_total REAL NOT NULL DEFAULT 0,
      purchases_count INTEGER NOT NULL DEFAULT 0,
      purchases_units REAL NOT NULL DEFAULT 0,
      purchases_total REAL NOT NULL DEFAULT 0,
      archived_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_code ON products(code);
    CREATE INDEX IF NOT EXISTS idx_products_dci ON products(dci);
    CREATE INDEX IF NOT EXISTS idx_batches_expiry_date ON batches(expiry_date);
    CREATE INDEX IF NOT EXISTS idx_batches_product_id ON batches(product_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
    CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);
    CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON sale_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_stock_purchases_created_at ON stock_purchases(created_at);
    CREATE INDEX IF NOT EXISTS idx_stock_purchases_product_id ON stock_purchases(product_id);
    CREATE INDEX IF NOT EXISTS idx_scan_history_scanned_at ON scan_history(scanned_at);
  `);

  // Idempotent migration for existing databases created before Stage 2
  const saleCols = new Set(db.prepare('PRAGMA table_info(sales);').all().map((c) => c.name));
  if (!saleCols.has('cash_given')) {
    db.exec('ALTER TABLE sales ADD COLUMN cash_given REAL;');
  }
  if (!saleCols.has('change_due')) {
    db.exec('ALTER TABLE sales ADD COLUMN change_due REAL;');
  }

  migrateSaleItemsForeignKey(db);
  reconcileBatchStocks(db);
}

function migrateSaleItemsForeignKey(db) {
  const fks = db.prepare('PRAGMA foreign_key_list(sale_items);').all();
  if (fks.length === 0) return;

  const batchFk = fks.find((fk) => fk.from === 'batch_id' && fk.table === 'batches');
  if (batchFk && String(batchFk.on_delete).toUpperCase() === 'SET NULL') {
    return;
  }

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    withTransaction(db, () => {
      db.exec(`
        CREATE TABLE sale_items_new (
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

        INSERT INTO sale_items_new (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total)
        SELECT id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total
        FROM sale_items;

        DROP TABLE sale_items;
        ALTER TABLE sale_items_new RENAME TO sale_items;
        CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
      `);
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const violations = db.prepare('PRAGMA foreign_key_check;').all();
  if (violations.length > 0) {
    throw new Error(`Foreign key check failed after sale_items migration: ${JSON.stringify(violations)}`);
  }
}

function reconcileBatchStocks(db) {
  withTransaction(db, () => {
    const productsWithBatches = db.prepare(`
      SELECT DISTINCT p.id, p.stock
      FROM products p
      INNER JOIN batches b ON b.product_id = p.id
    `).all();

    const positiveSumStmt = db.prepare(
      'SELECT COALESCE(SUM(qty), 0) AS total FROM batches WHERE product_id = ? AND qty > 0'
    );
    const earliestBatchStmt = db.prepare(
      `SELECT id FROM batches WHERE product_id = ? ORDER BY ${FEFO_ORDER_SQL} LIMIT 1`
    );
    const deleteZeroStmt = db.prepare('DELETE FROM batches WHERE product_id = ? AND qty <= 0');
    const deleteOtherZeroStmt = db.prepare(
      'DELETE FROM batches WHERE product_id = ? AND id != ? AND qty <= 0'
    );
    const setBatchQtyStmt = db.prepare('UPDATE batches SET qty = ? WHERE id = ?');
    const setProductStockStmt = db.prepare('UPDATE products SET stock = ? WHERE id = ?');

    for (const prod of productsWithBatches) {
      const batchSum = Number(positiveSumStmt.get(prod.id).total || 0);
      const productStock = Number(prod.stock || 0);

      if (batchSum > 0) {
        deleteZeroStmt.run(prod.id);
        setProductStockStmt.run(batchSum, prod.id);
      } else if (productStock > 0) {
        const earliest = earliestBatchStmt.get(prod.id);
        if (earliest) {
          setBatchQtyStmt.run(clampStockInt(productStock), earliest.id);
          deleteOtherZeroStmt.run(prod.id, earliest.id);
        }
      } else {
        deleteZeroStmt.run(prod.id);
        setProductStockStmt.run(0, prod.id);
      }
    }
  });
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDatabaseController({ dbPath, isPackaged = true }) {
  const MAX_CLIENT_SESSIONS = 64;
  const clientSessions = new Map();
  let activeClientId = 'local';
  let stateRev = 0;
  const stateListeners = new Set();
  let db = null;

  function normalizeClientId(clientId) {
    return typeof clientId === 'string' && clientId.trim() ? clientId.trim() : 'local';
  }

  function getOrCreateSession(clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    let sess = clientSessions.get(id);
    if (sess) return sess;
    if (clientSessions.size >= MAX_CLIENT_SESSIONS) {
      for (const key of clientSessions.keys()) {
        if (key !== 'local') {
          clientSessions.delete(key);
          break;
        }
      }
    }
    sess = { unlocked: false, lastActivityAt: 0, failedAttempts: 0, lockoutUntil: 0 };
    clientSessions.set(id, sess);
    return sess;
  }

  function resetOwnerSessionMemory() {
    clientSessions.clear();
  }

  function emitStateChange(reason = 'mutation') {
    stateRev += 1;
    const event = { rev: stateRev, reason: String(reason || 'mutation'), at: Date.now() };
    for (const listener of stateListeners) {
      try {
        listener(event);
      } catch {
        // Isolate listener failures
      }
    }
    return stateRev;
  }

  function runAsClient(clientId, fn) {
    const prev = activeClientId;
    activeClientId = normalizeClientId(clientId);
    try {
      const result = fn();
      if (result && typeof result.then === 'function') {
        throw new Error('runAsClient only supports synchronous functions');
      }
      return result;
    } finally {
      activeClientId = prev;
    }
  }

  function open() {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
    ensureSchema(db);
    seedIfEligible();
    resetOwnerSessionMemory();
    return db;
  }

  function getDb() {
    if (!db) {
      throw new Error('Database is not open');
    }
    return db;
  }

  function close() {
    resetOwnerSessionMemory();
    if (db) {
      db.close();
      db = null;
    }
  }

  function isOwnerPinSet() {
    const database = getDb();
    const hash = getSettingRaw(database, RESERVED_OWNER_PIN_HASH, '');
    const salt = getSettingRaw(database, RESERVED_OWNER_PIN_SALT, '');
    return Boolean(hash && salt);
  }

  function getOwnerAutoLockMinutes() {
    const raw = getSettingRaw(getDb(), RESERVED_OWNER_AUTO_LOCK_MIN, DEFAULT_OWNER_AUTO_LOCK_MINUTES);
    const num = Number(raw);
    if (Number.isInteger(num) && (num === 0 || (num >= 1 && num <= 120))) {
      return num;
    }
    return DEFAULT_OWNER_AUTO_LOCK_MINUTES;
  }

  function isOwnerUnlocked(nowMs = Date.now(), clientId = activeClientId) {
    if (!isOwnerPinSet()) return true;
    const sess = clientSessions.get(normalizeClientId(clientId));
    if (!sess || !sess.unlocked) return false;
    const autoLockMinutes = getOwnerAutoLockMinutes();
    if (autoLockMinutes > 0 && nowMs - sess.lastActivityAt >= autoLockMinutes * 60_000) {
      sess.unlocked = false;
      return false;
    }
    return true;
  }

  function touchOwnerActivity(nowMs = Date.now(), clientId = activeClientId) {
    const sess = clientSessions.get(normalizeClientId(clientId));
    if (sess && sess.unlocked) {
      sess.lastActivityAt = nowMs;
    }
  }

  function getOwnerAuthStatus(nowMs = Date.now(), clientId = activeClientId) {
    const hasPin = isOwnerPinSet();
    const unlocked = isOwnerUnlocked(nowMs, clientId);
    const autoLockMinutes = getOwnerAutoLockMinutes();
    const sess = clientSessions.get(normalizeClientId(clientId));
    const lockoutRemainingSec =
      sess && sess.lockoutUntil > nowMs ? Math.ceil((sess.lockoutUntil - nowMs) / 1000) : 0;
    return { hasPin, unlocked, autoLockMinutes, lockoutRemainingSec };
  }

  function ownerLockedFailure(nowMs = Date.now(), clientId = activeClientId) {
    return {
      ok: false,
      errorCode: 'OWNER_LOCKED',
      message: 'Owner PIN required',
      ownerAuth: getOwnerAuthStatus(nowMs, clientId),
      state: getAllState(clientId),
    };
  }

  function throwIfOwnerLocked(clientId = activeClientId) {
    if (!isOwnerUnlocked(Date.now(), clientId)) {
      const err = new Error('OWNER_LOCKED: Owner PIN required');
      err.code = 'OWNER_LOCKED';
      throw err;
    }
  }

  function verifyCurrentPinWithLockout(pin, nowMs = Date.now(), clientId = activeClientId) {
    const sess = getOrCreateSession(clientId);
    if (sess.lockoutUntil > nowMs) {
      return {
        ok: false,
        errorCode: 'PIN_LOCKED_OUT',
        message: 'Too many attempts. Please wait.',
        retryAfterSec: Math.ceil((sess.lockoutUntil - nowMs) / 1000),
        ownerAuth: getOwnerAuthStatus(nowMs, clientId),
      };
    }
    const database = getDb();
    const salt = getSettingRaw(database, RESERVED_OWNER_PIN_SALT, '');
    const hash = getSettingRaw(database, RESERVED_OWNER_PIN_HASH, '');
    if (!verifyPinHash(typeof pin === 'string' ? pin : '', salt, hash)) {
      sess.failedAttempts += 1;
      if (sess.failedAttempts >= MAX_PIN_ATTEMPTS) {
        sess.lockoutUntil = nowMs + PIN_LOCKOUT_MS;
        sess.failedAttempts = 0;
        return {
          ok: false,
          errorCode: 'PIN_LOCKED_OUT',
          message: 'Too many attempts. Please wait.',
          retryAfterSec: Math.ceil(PIN_LOCKOUT_MS / 1000),
          ownerAuth: getOwnerAuthStatus(nowMs, clientId),
        };
      }
      return {
        ok: false,
        errorCode: 'INVALID_PIN',
        message: 'Incorrect PIN',
        attemptsRemaining: MAX_PIN_ATTEMPTS - sess.failedAttempts,
        ownerAuth: getOwnerAuthStatus(nowMs, clientId),
      };
    }
    sess.failedAttempts = 0;
    sess.lockoutUntil = 0;
    return { ok: true };
  }

  function setOwnerPin({ newPin, currentPin = '' } = {}, nowMs = Date.now(), clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    if (!isValidPinFormat(newPin)) {
      return {
        ok: false,
        errorCode: 'INVALID_PIN_FORMAT',
        message: 'PIN must be 4 to 6 digits',
        ownerAuth: getOwnerAuthStatus(nowMs, id),
      };
    }
    if (isOwnerPinSet()) {
      const check = verifyCurrentPinWithLockout(currentPin, nowMs, id);
      if (!check.ok) {
        return {
          ...check,
          message: check.errorCode === 'INVALID_PIN' ? 'Incorrect current PIN' : check.message,
        };
      }
    }
    const { salt, hash } = hashPin(newPin);
    withTransaction(getDb(), () => {
      setSettingRaw(db, RESERVED_OWNER_PIN_HASH, hash);
      setSettingRaw(db, RESERVED_OWNER_PIN_SALT, salt);
      if (getSettingRaw(db, RESERVED_OWNER_AUTO_LOCK_MIN, null) === null) {
        setSettingRaw(db, RESERVED_OWNER_AUTO_LOCK_MIN, DEFAULT_OWNER_AUTO_LOCK_MINUTES);
      }
      markInitialized(db);
    });
    for (const [key, otherSess] of clientSessions.entries()) {
      if (key !== id) {
        otherSess.unlocked = false;
        otherSess.lastActivityAt = 0;
      }
    }
    const callerSess = getOrCreateSession(id);
    callerSess.failedAttempts = 0;
    callerSess.lockoutUntil = 0;
    callerSess.unlocked = true;
    callerSess.lastActivityAt = nowMs;
    emitStateChange('auth');
    return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
  }

  function unlockOwnerSession(pin, nowMs = Date.now(), clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    if (!isOwnerPinSet()) {
      return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
    }
    const check = verifyCurrentPinWithLockout(pin, nowMs, id);
    if (!check.ok) return check;
    const sess = getOrCreateSession(id);
    sess.unlocked = true;
    sess.lastActivityAt = nowMs;
    return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
  }

  function lockOwnerSession(nowMs = Date.now(), clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    const sess = clientSessions.get(id);
    if (sess) {
      sess.unlocked = false;
      sess.lastActivityAt = 0;
    }
    return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
  }

  function disableOwnerPin(currentPin, nowMs = Date.now(), clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    if (!isOwnerPinSet()) {
      return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
    }
    const check = verifyCurrentPinWithLockout(currentPin, nowMs, id);
    if (!check.ok) return check;
    withTransaction(getDb(), () => {
      db.prepare('DELETE FROM settings WHERE key IN (?, ?)').run(
        RESERVED_OWNER_PIN_HASH,
        RESERVED_OWNER_PIN_SALT
      );
      markInitialized(db);
    });
    resetOwnerSessionMemory();
    emitStateChange('auth');
    return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
  }

  function setOwnerAutoLockMinutes(minutes, nowMs = Date.now(), clientId = activeClientId) {
    const id = normalizeClientId(clientId);
    if (!isOwnerUnlocked(nowMs, id)) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: getOwnerAuthStatus(nowMs, id),
      };
    }
    if (typeof minutes !== 'number' || !Number.isInteger(minutes) || !(minutes === 0 || (minutes >= 1 && minutes <= 120))) {
      return {
        ok: false,
        errorCode: 'INVALID_VALUE',
        message: 'Invalid auto-lock duration',
        ownerAuth: getOwnerAuthStatus(nowMs, id),
      };
    }
    withTransaction(getDb(), () => {
      setSettingRaw(db, RESERVED_OWNER_AUTO_LOCK_MIN, minutes);
      markInitialized(db);
    });
    touchOwnerActivity(nowMs, id);
    emitStateChange('auth');
    return { ok: true, ownerAuth: getOwnerAuthStatus(nowMs, id) };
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

  function syncProductStockInternal(productId, fallbackStock) {
    const row = db
      .prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(qty), 0) AS total FROM batches WHERE product_id = ? AND qty > 0')
      .get(productId);
    const count = Number(row.cnt || 0);
    const nextStock = count > 0 ? Number(row.total || 0) : clampStockInt(fallbackStock);
    db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(nextStock, productId);
    return nextStock;
  }

  function replaceProductBatchesInternal(productId, batchList) {
    const validBatches = (Array.isArray(batchList) ? batchList : [])
      .map((b) => ({ ...b, qty: clampStockInt(b?.qty) }))
      .filter((b) => b.qty > 0);
    const upsertBatchStmt = db.prepare(`
      INSERT INTO batches (id, product_id, lot, expiry_date, serial, qty)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        product_id = excluded.product_id,
        lot = excluded.lot,
        expiry_date = excluded.expiry_date,
        serial = excluded.serial,
        qty = excluded.qty
    `);
    const existingRows = db.prepare('SELECT id FROM batches WHERE product_id = ?').all(productId);
    const keepIds = new Set();
    for (const raw of validBatches) {
      const id = String(raw.id || makeId('b'));
      keepIds.add(id);
      upsertBatchStmt.run(
        id,
        productId,
        String(raw.lot || '').trim(),
        String(raw.expiry ?? raw.expiryDate ?? '').trim(),
        String(raw.serial || '').trim(),
        raw.qty
      );
    }
    for (const row of existingRows) {
      if (!keepIds.has(row.id)) {
        db.prepare('DELETE FROM batches WHERE id = ?').run(row.id);
      }
    }
    return validBatches;
  }

  function saveProductsInternal(items) {
    const stmt = upsertProductStmt();
    const keepIds = new Set();
    for (const raw of items) {
      const id = String(raw.id || makeId('p'));
      keepIds.add(id);
      const initialStock = clampStockInt(raw.stock);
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
        initialStock,
        String(raw.source || 'manual'),
        String(raw.notes || ''),
        String(raw.updatedAt || new Date().toISOString())
      );
      if (Array.isArray(raw.batches)) {
        replaceProductBatchesInternal(id, raw.batches);
      }
      syncProductStockInternal(id, initialStock);
    }
    deleteMissingIds(db, 'products', keepIds);
    markInitialized(db);
  }

  function saveBatchesInternal(items) {
    const validItems = items
      .map((raw) => ({ ...raw, qty: clampStockInt(raw?.qty) }))
      .filter((raw) => raw.qty > 0);
    const affectedProductIds = new Set(
      db.prepare('SELECT DISTINCT product_id FROM batches').all().map((r) => r.product_id)
    );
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
    for (const raw of validItems) {
      const id = String(raw.id || makeId('b'));
      const productId = String(raw.productId || '');
      keepIds.add(id);
      affectedProductIds.add(productId);
      stmt.run(
        id,
        productId,
        String(raw.lot || '').trim(),
        String(raw.expiry ?? raw.expiryDate ?? '').trim(),
        String(raw.serial || '').trim(),
        raw.qty
      );
    }
    deleteMissingIds(db, 'batches', keepIds);

    const getProductStockStmt = db.prepare('SELECT stock FROM products WHERE id = ?');
    for (const productId of affectedProductIds) {
      const prod = getProductStockStmt.get(productId);
      if (prod) {
        syncProductStockInternal(productId, prod.stock);
      }
    }
    markInitialized(db);
  }

  function listProducts() {
    return getDb()
      .prepare('SELECT * FROM products ORDER BY rowid ASC')
      .all()
      .map(mapProductRow);
  }

  function saveProducts(items) {
    throwIfOwnerLocked();
    if (!Array.isArray(items)) throw new TypeError('Products payload must be an array');
    withTransaction(getDb(), () => saveProductsInternal(items));
    touchOwnerActivity();
    emitStateChange('products');
    return listProducts();
  }

  function upsertProduct(product) {
    throwIfOwnerLocked();
    if (!product || typeof product !== 'object') throw new TypeError('Product must be an object');
    const id = String(product.id || makeId('p'));
    withTransaction(getDb(), () => {
      const initialStock = clampStockInt(product.stock);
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
        initialStock,
        String(product.source || 'manual'),
        String(product.notes || ''),
        String(product.updatedAt || new Date().toISOString())
      );
      if (Array.isArray(product.batches)) {
        replaceProductBatchesInternal(id, product.batches);
      }
      syncProductStockInternal(id, initialStock);
      markInitialized(db);
    });
    touchOwnerActivity();
    emitStateChange('products');
    const row = getDb().prepare('SELECT * FROM products WHERE id = ?').get(id);
    return row ? mapProductRow(row) : null;
  }

  function deleteProduct(id) {
    throwIfOwnerLocked();
    const cleanId = String(id || '');
    const info = withTransaction(getDb(), () => {
      markInitialized(db);
      return db.prepare('DELETE FROM products WHERE id = ?').run(cleanId);
    });
    touchOwnerActivity();
    if (info.changes > 0) emitStateChange('products');
    return { deleted: info.changes > 0 };
  }

  function saveProductAtomic(product, options = {}) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    if (!product || typeof product !== 'object') {
      return {
        ok: false,
        errorCode: 'INVALID_PRODUCT',
        message: 'Product code and name are required',
        state: getAllState(),
      };
    }
    const cleanCode = String(product.code || '').trim();
    const cleanName = String(product.name || '').trim();
    if (!cleanCode || !cleanName) {
      return {
        ok: false,
        errorCode: 'INVALID_PRODUCT',
        message: 'Product code and name are required',
        state: getAllState(),
      };
    }

    const cleanProviderPrice = toFiniteNumber(product.providerPrice, 0);
    const cleanCustomPrice = toNullableNumber(product.customPrice);
    const cleanPurchasePrice = toNullableNumber(product.purchasePrice);
    if (
      cleanProviderPrice < 0 ||
      (cleanCustomPrice !== null && cleanCustomPrice < 0) ||
      (cleanPurchasePrice !== null && cleanPurchasePrice < 0)
    ) {
      return {
        ok: false,
        errorCode: 'INVALID_PRODUCT',
        message: 'Prices cannot be negative',
        state: getAllState(),
      };
    }

    const id = String(product.id || makeId('p'));
    const derivedAltCodes = Array.isArray(product.altCodes)
      ? deriveAltCodes(cleanCode, product.altCodes)
      : deriveAltCodes(cleanCode);
    let duplicateProduct = null;
    withTransaction(getDb(), () => {
      const existingRow = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(id);
      if (!existingRow) {
        const existingProducts = db
          .prepare('SELECT * FROM products')
          .all()
          .map(mapProductRow);
        const { byCode } = buildProductCodeIndex(existingProducts);
        const dup = findMatchedProduct(byCode, { code: cleanCode, altCodes: derivedAltCodes });
        if (dup) {
          duplicateProduct = { id: dup.id, name: dup.name, code: dup.code };
          return;
        }
      }
      const prevStock = existingRow ? clampStockInt(existingRow.stock) : 0;
      const prevBatchMap =
        existingRow && Array.isArray(product.batches)
          ? new Map(
              db
                .prepare('SELECT id, qty FROM batches WHERE product_id = ? AND qty > 0')
                .all(id)
                .map((r) => [r.id, clampStockInt(r.qty)])
            )
          : new Map();
      const initialStock = clampStockInt(product.stock);
      const nowIso = String(product.updatedAt || new Date().toISOString());
      upsertProductStmt().run(
        id,
        cleanCode,
        JSON.stringify(derivedAltCodes),
        String(product.format || inferCodeFormat(cleanCode)),
        cleanName,
        String(product.dci || '').trim(),
        String(product.brand || '').trim(),
        JSON.stringify(normalizeStringArray(product.tags)),
        cleanPurchasePrice,
        cleanProviderPrice,
        cleanCustomPrice,
        initialStock,
        String(product.source || 'manual'),
        String(product.notes || ''),
        nowIso
      );
      let replacedBatches = [];
      if (Array.isArray(product.batches)) {
        replacedBatches = replaceProductBatchesInternal(id, product.batches);
      }
      const nextStock = syncProductStockInternal(id, initialStock);
      if (options.logPurchase !== false) {
        let purchasedQty = 0;
        if (existingRow && Array.isArray(product.batches) && prevBatchMap.size > 0) {
          for (const b of replacedBatches) {
            const prevQty = b.id ? prevBatchMap.get(String(b.id)) || 0 : 0;
            purchasedQty += Math.max(0, b.qty - prevQty);
          }
        } else {
          purchasedQty = Math.max(0, nextStock - prevStock);
        }
        if (purchasedQty > 0) {
          const savedRow = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
          insertStockPurchaseInternal(db, {
            productId: id,
            code: savedRow.code,
            name: savedRow.name,
            qty: purchasedQty,
            unitCost: resolvePurchaseUnitCost(savedRow, options.unitCost),
            source: existingRow ? 'edit_restock' : 'quick_add',
            note: String(options.purchaseNote || ''),
            createdAt: nowIso,
          });
        }
      }
      if (options.clearDemoFlag === true) {
        setSettingRaw(db, RESERVED_IS_DEMO, false);
      }
      markInitialized(db);
    });

    if (duplicateProduct) {
      return {
        ok: false,
        errorCode: 'DUPLICATE_CODE',
        message: 'A product with this barcode already exists',
        existingProduct: duplicateProduct,
        state: getAllState(),
      };
    }

    touchOwnerActivity();
    emitStateChange('products');
    const row = getDb().prepare('SELECT * FROM products WHERE id = ?').get(id);
    return {
      ok: true,
      product: row ? mapProductRow(row) : null,
      state: getAllState(),
    };
  }

  function deleteProductAtomic(id) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    const cleanId = String(id || '');
    const info = withTransaction(getDb(), () => {
      db.prepare("DELETE FROM scan_history WHERE product_id = ? AND format != 'Sale'").run(cleanId);
      const delInfo = db.prepare('DELETE FROM products WHERE id = ?').run(cleanId);
      markInitialized(db);
      return delInfo;
    });
    touchOwnerActivity();
    if (info.changes > 0) emitStateChange('products');
    return {
      ok: true,
      deleted: info.changes > 0,
      state: getAllState(),
    };
  }

  function addBatchAtomic(productId, batchData) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    const cleanPid = String(productId || '');
    const qty = clampStockInt(batchData?.qty);
    if (qty <= 0) {
      return {
        ok: false,
        errorCode: 'INVALID_QTY',
        message: 'Batch quantity must be a positive integer',
        state: getAllState(),
      };
    }

    let insertedRow = null;
    let notFound = false;
    withTransaction(getDb(), () => {
      const productRow = db.prepare('SELECT * FROM products WHERE id = ?').get(cleanPid);
      if (!productRow) {
        notFound = true;
        return;
      }
      const batchId = String(batchData?.id || makeId('b'));
      const nowIso = new Date().toISOString();
      db.prepare(`
        INSERT INTO batches (id, product_id, lot, expiry_date, serial, qty)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        batchId,
        cleanPid,
        String(batchData?.lot || '').trim(),
        String(batchData?.expiry ?? batchData?.expiryDate ?? '').trim(),
        String(batchData?.serial || '').trim(),
        qty
      );
      syncProductStockInternal(cleanPid, 0);
      insertStockPurchaseInternal(db, {
        productId: cleanPid,
        code: productRow.code,
        name: productRow.name,
        qty,
        unitCost: resolvePurchaseUnitCost(productRow, batchData?.unitCost),
        source: 'add_batch',
        createdAt: nowIso,
      });
      db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(nowIso, cleanPid);
      markInitialized(db);
      insertedRow = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId);
    });

    if (notFound) {
      return {
        ok: false,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: 'Product not found',
        state: getAllState(),
      };
    }
    touchOwnerActivity();
    emitStateChange('batches');
    return {
      ok: true,
      batch: insertedRow ? mapBatchRow(insertedRow) : null,
      state: getAllState(),
    };
  }

  function adjustBatchQtyAtomic(batchId, delta) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    if (typeof delta !== 'number' || !Number.isInteger(delta)) {
      return {
        ok: false,
        errorCode: 'INVALID_QTY',
        message: 'Delta must be an integer',
        state: getAllState(),
      };
    }
    const cleanBid = String(batchId || '');
    let notFound = false;
    let newQty = 0;

    withTransaction(getDb(), () => {
      const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(cleanBid);
      if (!batch) {
        notFound = true;
        return;
      }
      newQty = Math.max(0, clampStockInt(batch.qty) + delta);
      if (newQty === 0) {
        db.prepare('DELETE FROM batches WHERE id = ?').run(cleanBid);
      } else {
        db.prepare('UPDATE batches SET qty = ? WHERE id = ?').run(newQty, cleanBid);
      }
      syncProductStockInternal(batch.product_id, 0);
      const nowIso = new Date().toISOString();
      if (delta > 0) {
        const productRow = db.prepare('SELECT * FROM products WHERE id = ?').get(batch.product_id);
        if (productRow) {
          insertStockPurchaseInternal(db, {
            productId: batch.product_id,
            code: productRow.code,
            name: productRow.name,
            qty: delta,
            unitCost: resolvePurchaseUnitCost(productRow),
            source: 'batch_adjust',
            createdAt: nowIso,
          });
        }
      }
      db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(nowIso, batch.product_id);
      markInitialized(db);
    });

    if (notFound) {
      return {
        ok: false,
        errorCode: 'BATCH_NOT_FOUND',
        message: 'Batch not found',
        state: getAllState(),
      };
    }
    touchOwnerActivity();
    emitStateChange('batches');
    return {
      ok: true,
      deleted: newQty === 0,
      qty: newQty,
      state: getAllState(),
    };
  }

  function adjustProductStockAtomic(productId, delta) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    if (typeof delta !== 'number' || !Number.isInteger(delta)) {
      return {
        ok: false,
        errorCode: 'INVALID_QTY',
        message: 'Delta must be an integer',
        state: getAllState(),
      };
    }
    const cleanPid = String(productId || '');
    let failure = null;
    let newStock = 0;

    withTransaction(getDb(), () => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(cleanPid);
      if (!product) {
        failure = { errorCode: 'PRODUCT_NOT_FOUND', message: 'Product not found' };
        return;
      }
      const activeCount = Number(
        db
          .prepare('SELECT COUNT(*) AS cnt FROM batches WHERE product_id = ? AND qty > 0')
          .get(cleanPid).cnt || 0
      );
      if (activeCount > 0) {
        failure = {
          errorCode: 'PRODUCT_HAS_BATCHES',
          message: 'Cannot adjust total stock directly when batches exist',
        };
        return;
      }
      newStock = Math.max(0, clampStockInt(product.stock) + delta);
      const nowIso = new Date().toISOString();
      db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?').run(
        newStock,
        nowIso,
        cleanPid
      );
      if (delta > 0) {
        insertStockPurchaseInternal(db, {
          productId: cleanPid,
          code: product.code,
          name: product.name,
          qty: delta,
          unitCost: resolvePurchaseUnitCost(product),
          source: 'stock_adjust',
          createdAt: nowIso,
        });
      }
      markInitialized(db);
    });

    if (failure) {
      return { ok: false, ...failure, state: getAllState() };
    }
    touchOwnerActivity();
    emitStateChange('products');
    return { ok: true, stock: newStock, state: getAllState() };
  }

  function listBatches() {
    return getDb()
      .prepare('SELECT * FROM batches ORDER BY rowid ASC')
      .all()
      .map(mapBatchRow);
  }

  function listActiveBatches() {
    return getDb()
      .prepare(`SELECT * FROM batches WHERE qty > 0 ORDER BY ${FEFO_ORDER_SQL}`)
      .all()
      .map(mapBatchRow);
  }

  function saveBatches(items) {
    throwIfOwnerLocked();
    if (!Array.isArray(items)) throw new TypeError('Batches payload must be an array');
    withTransaction(getDb(), () => saveBatchesInternal(items));
    touchOwnerActivity();
    emitStateChange('batches');
    return listBatches();
  }

  function listProviderMappings() {
    return getDb()
      .prepare('SELECT * FROM provider_mappings ORDER BY rowid ASC')
      .all()
      .map(mapProviderMappingRow);
  }

  function saveProviderMappingsInternal(items) {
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
  }

  function saveProviderMappings(items) {
    throwIfOwnerLocked();
    if (!Array.isArray(items)) throw new TypeError('Provider mappings payload must be an array');
    withTransaction(getDb(), () => saveProviderMappingsInternal(items));
    touchOwnerActivity();
    emitStateChange('mappings');
    return listProviderMappings();
  }

  function listScanHistory() {
    return getDb()
      .prepare('SELECT * FROM scan_history ORDER BY scanned_at DESC, rowid DESC')
      .all()
      .map(mapScanHistoryRow);
  }

  function recordScanHistory(entry) {
    if (!entry || typeof entry !== 'object') {
      throw new TypeError('Scan history entry must be an object');
    }
    withTransaction(getDb(), () => {
      const format = String(entry.format || 'Unknown');
      const candidatePid = entry.productId ? String(entry.productId) : null;
      const validPid =
        candidatePid && db.prepare('SELECT 1 FROM products WHERE id = ?').get(candidatePid)
          ? candidatePid
          : null;

      if (validPid && format !== 'Sale') {
        db.prepare("DELETE FROM scan_history WHERE product_id = ? AND format != 'Sale'").run(validPid);
      }

      const id = String(entry.id || makeId('sh'));
      db.prepare(`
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
      `).run(
        id,
        validPid,
        String(entry.name || ''),
        String(entry.code || ''),
        format,
        toFiniteNumber(entry.price, 0),
        String(entry.timestamp || ''),
        Date.now()
      );

      pruneScanHistoryInternal(db);
      markInitialized(db);
    });

    emitStateChange('history');
    const scanHistory = listScanHistory();
    return { ok: true, scanHistory, state: getAllState() };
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
    emitStateChange('history');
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

  function completeSale(payload = {}, nowDate = new Date()) {
    const { items, cashGiven, paymentMethod = 'cash', note = '' } = payload || {};
    const parsedNow = nowDate instanceof Date ? nowDate : new Date(nowDate);
    const now = Number.isNaN(parsedNow.getTime()) ? new Date() : parsedNow;
    const todayStamp = formatLocalDate(now);
    const saleId = makeId('sale');
    const createdAt = now.toISOString();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const database = getDb();
    database.exec('BEGIN IMMEDIATE');
    const rollbackAndFail = (errorCode, message, details) => {
      try {
        database.exec('ROLLBACK');
      } catch {
        // Ignore if already rolled back
      }
      return { ok: false, errorCode, message, details, state: getAllState() };
    };

    try {
      if (!Array.isArray(items) || items.length === 0) {
        return rollbackAndFail('INVALID_QTY', 'Invalid quantity or price', {
          productId: null,
          requested: 0,
        });
      }

      // 1. Validate every individual line item and aggregate quantities by productId
      const normalizedItems = [];
      const qtyByProduct = new Map();
      for (const raw of items) {
        const rawQty = raw?.qty;
        const rawPrice = raw?.unitPrice;
        const hasExplicitPrice = rawPrice !== null && rawPrice !== undefined && rawPrice !== '';
        const parsedPrice = hasExplicitPrice ? Number(rawPrice) : 0;

        if (
          typeof rawQty !== 'number' ||
          !Number.isInteger(rawQty) ||
          rawQty <= 0 ||
          (hasExplicitPrice && (!Number.isFinite(parsedPrice) || parsedPrice < 0))
        ) {
          return rollbackAndFail('INVALID_QTY', 'Invalid quantity or price', {
            productId: raw?.productId ?? null,
            requested: rawQty ?? null,
          });
        }

        const productId = raw?.productId ? String(raw.productId) : '';
        normalizedItems.push({
          id: makeId('si'),
          productId,
          code: String(raw?.code || ''),
          name: String(raw?.name ?? raw?.productName ?? ''),
          qty: rawQty,
          unitPrice: 0,
          lineTotal: 0,
        });
        qtyByProduct.set(productId, (qtyByProduct.get(productId) || 0) + rawQty);
      }

      // Validate product existence, authoritative DB price, and non-expired FEFO available stock
      const selectProductStmt = database.prepare(
        'SELECT id, code, name, stock, provider_price, custom_price FROM products WHERE id = ?'
      );
      const fefoBatchesStmt = database.prepare(
        `SELECT * FROM batches WHERE product_id = ? AND qty > 0 ORDER BY ${FEFO_ORDER_SQL}`
      );

      const productPlans = new Map();
      const dbPriceByProduct = new Map();
      for (const [productId, requestedQty] of qtyByProduct.entries()) {
        if (!productId) {
          return rollbackAndFail('PRODUCT_NOT_FOUND', 'Product not found', { productId: null });
        }
        const product = selectProductStmt.get(productId);
        if (!product) {
          return rollbackAndFail('PRODUCT_NOT_FOUND', 'Product not found', { productId });
        }
        const dbUnitPrice = roundMoney(
          Math.max(
            0,
            product.custom_price !== null && product.custom_price !== undefined
              ? Number(product.custom_price)
              : Number(product.provider_price || 0)
          )
        );
        dbPriceByProduct.set(productId, { dbUnitPrice, product });

        const activeBatches = fefoBatchesStmt.all(productId);
        if (activeBatches.length > 0) {
          const validBatches = activeBatches.filter(
            (b) => !isExpiryDateExpired(b.expiry_date, todayStamp)
          );
          if (validBatches.length === 0) {
            return rollbackAndFail(
              'ALL_BATCHES_EXPIRED',
              'All active batches for this product are expired',
              {
                productId,
                name: product.name,
                available: 0,
                requested: requestedQty,
              }
            );
          }
          const sellableAvailable = validBatches.reduce((sum, b) => sum + Number(b.qty || 0), 0);
          const totalBatchQty = activeBatches.reduce((sum, b) => sum + Number(b.qty || 0), 0);
          if (requestedQty > sellableAvailable) {
            return rollbackAndFail('INSUFFICIENT_STOCK', 'Requested quantity exceeds available stock', {
              productId,
              name: product.name,
              available: sellableAvailable,
              requested: requestedQty,
            });
          }
          productPlans.set(productId, {
            product,
            activeBatches,
            validBatches,
            available: sellableAvailable,
            totalBatchQty,
            requestedQty,
          });
        } else {
          const available = clampStockInt(product.stock);
          if (available === 0) {
            return rollbackAndFail('OUT_OF_STOCK', 'Product is out of stock', {
              productId,
              name: product.name,
              available: 0,
              requested: requestedQty,
            });
          }
          if (requestedQty > available) {
            return rollbackAndFail('INSUFFICIENT_STOCK', 'Requested quantity exceeds available stock', {
              productId,
              name: product.name,
              available,
              requested: requestedQty,
            });
          }
          productPlans.set(productId, {
            product,
            activeBatches: [],
            validBatches: [],
            available,
            totalBatchQty: available,
            requestedQty,
          });
        }
      }

      // Apply authoritative DB prices & fallback code/name before computing total
      for (const it of normalizedItems) {
        const entry = dbPriceByProduct.get(it.productId);
        it.code = it.code || String(entry.product.code || '');
        it.name = it.name || String(entry.product.name || '');
        it.unitPrice = entry.dbUnitPrice;
        it.lineTotal = roundMoney(it.qty * entry.dbUnitPrice);
      }

      // 2. Exact monetary math (authoritative backend total)
      const total = roundMoney(normalizedItems.reduce((sum, it) => sum + it.lineTotal, 0));
      let cashGivenVal = null;
      let changeDueVal = null;
      if (cashGiven !== null && cashGiven !== undefined && cashGiven !== '') {
        const cashNum = Number(cashGiven);
        if (!Number.isFinite(cashNum)) {
          return rollbackAndFail('INSUFFICIENT_CASH', 'Cash given is less than total', {
            total,
            cashGiven,
            remaining: total,
          });
        }
        const parsedCash = roundMoney(cashNum);
        if (parsedCash < total) {
          return rollbackAndFail('INSUFFICIENT_CASH', 'Cash given is less than total', {
            total,
            cashGiven: parsedCash,
            remaining: roundMoney(total - parsedCash),
          });
        }
        cashGivenVal = parsedCash;
        changeDueVal = roundMoney(parsedCash - total);
      }

      // 3. Insert sale, deduct non-expired FEFO once per product, delete depleted batches
      database
        .prepare(`
          INSERT INTO sales (id, created_at, total, cash_given, change_due, payment_method, note)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          saleId,
          createdAt,
          total,
          cashGivenVal,
          changeDueVal,
          String(paymentMethod || 'cash'),
          String(note || '')
        );

      const deleteBatchStmt = database.prepare('DELETE FROM batches WHERE id = ?');
      const updateBatchQtyStmt = database.prepare('UPDATE batches SET qty = ? WHERE id = ?');
      const updateProductTimestampStmt = database.prepare(
        'UPDATE products SET updated_at = ? WHERE id = ?'
      );
      const decUnbatchedProductStmt = database.prepare(
        'UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?'
      );
      const insertItemStmt = database.prepare(`
        INSERT INTO sale_items (id, sale_id, product_id, batch_id, code, name, qty, unit_price, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const productBatchIdMap = new Map();
      for (const [productId, plan] of productPlans.entries()) {
        if (plan.activeBatches.length > 0) {
          let remaining = plan.requestedQty;
          const consumedBatches = [];
          for (const batch of plan.validBatches) {
            if (remaining <= 0) break;
            const batchQty = Number(batch.qty || 0);
            const deduct = Math.min(remaining, batchQty);
            const newQty = batchQty - deduct;
            remaining -= deduct;
            consumedBatches.push({ id: batch.id, survived: newQty > 0 });
            if (newQty === 0) {
              deleteBatchStmt.run(batch.id);
            } else {
              updateBatchQtyStmt.run(newQty, batch.id);
            }
          }
          if (remaining !== 0) {
            throw new Error(`FEFO invariant violated for product ${productId}: remaining=${remaining}`);
          }
          const updatedStock = syncProductStockInternal(productId, 0);
          updateProductTimestampStmt.run(createdAt, productId);
          if (updatedStock !== plan.totalBatchQty - plan.requestedQty || updatedStock < 0) {
            throw new Error(
              `Stock invariant violated for product ${productId}: expected ${plan.totalBatchQty - plan.requestedQty}, got ${updatedStock}`
            );
          }
          productBatchIdMap.set(
            productId,
            consumedBatches.length === 1 && consumedBatches[0].survived ? consumedBatches[0].id : null
          );
        } else {
          decUnbatchedProductStmt.run(plan.requestedQty, createdAt, productId);
          productBatchIdMap.set(productId, null);
        }
      }

      for (const it of normalizedItems) {
        insertItemStmt.run(
          it.id,
          saleId,
          it.productId,
          productBatchIdMap.get(it.productId) ?? null,
          it.code,
          it.name,
          it.qty,
          it.unitPrice,
          it.lineTotal
        );
      }

      const totalUnits = normalizedItems.reduce((sum, it) => sum + it.qty, 0);
      const label = `Vente (${totalUnits} ${totalUnits === 1 ? 'article' : 'articles'})`;
      database
        .prepare(`
          INSERT INTO scan_history (id, product_id, name, code, format, price, timestamp, scanned_at)
          VALUES (?, NULL, ?, ?, 'Sale', ?, ?, ?)
        `)
        .run(makeId('sh-sale'), label, saleId, total, hhmm, now.getTime());

      pruneScanHistoryInternal(database);
      markInitialized(database);
      database.exec('COMMIT');
    } catch (err) {
      try {
        database.exec('ROLLBACK');
      } catch {
        // SQLite may already have rolled back
      }
      throw err;
    }

    emitStateChange('sale');
    return {
      ok: true,
      sale: listSales(1)[0] || null,
      state: getAllState(),
    };
  }

  function getTodaySalesSummary(localDateStr) {
    const resolvedDateStr = localDateStr ? String(localDateStr).trim() : formatLocalDate(new Date());
    const match = resolvedDateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      throw new Error(`Invalid localDateStr (expected YYYY-MM-DD): ${resolvedDateStr}`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const startDate = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      startDate.getFullYear() !== year ||
      startDate.getMonth() !== month - 1 ||
      startDate.getDate() !== day
    ) {
      throw new Error(`Invalid calendar date: ${resolvedDateStr}`);
    }
    const endDate = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    const database = getDb();
    const salesRows = database
      .prepare('SELECT * FROM sales WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC, rowid DESC')
      .all(startIso, endIso);
    const itemsStmt = database.prepare('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY rowid ASC');

    const sales = salesRows.map((s) => ({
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

    const saleCount = sales.length;
    const totalRevenue = roundMoney(sales.reduce((sum, s) => sum + Number(s.total || 0), 0));
    const totalUnits = sales.reduce(
      (sum, s) => sum + s.items.reduce((u, it) => u + Number(it.qty || 0), 0),
      0
    );

    return {
      date: resolvedDateStr,
      saleCount,
      totalUnits,
      totalRevenue,
      sales,
    };
  }

  function saveSettingsInternal(settings) {
    for (const [key, value] of Object.entries(settings)) {
      if (RESERVED_KEYS.has(key)) continue;
      setSettingRaw(db, key, value);
    }
    markInitialized(db);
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
    if (!isOwnerUnlocked()) {
      const currentSettings = getSettings();
      for (const [key, value] of Object.entries(settings)) {
        if (RESERVED_KEYS.has(key) || EMPLOYEE_SAFE_SETTINGS.has(key)) continue;
        if (currentSettings[key] !== value) {
          return {
            ok: false,
            errorCode: 'OWNER_LOCKED',
            message: 'Owner PIN required to change counter settings',
            ownerAuth: getOwnerAuthStatus(),
          };
        }
      }
      let wroteSafe = false;
      withTransaction(getDb(), () => {
        for (const [key, value] of Object.entries(settings)) {
          if (EMPLOYEE_SAFE_SETTINGS.has(key)) {
            setSettingRaw(db, key, value);
            wroteSafe = true;
          }
        }
        markInitialized(db);
      });
      if (wroteSafe) emitStateChange('settings');
      return getSettings();
    }
    withTransaction(getDb(), () => saveSettingsInternal(settings));
    touchOwnerActivity();
    emitStateChange('settings');
    return getSettings();
  }

  function resetDemoData() {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    withTransaction(getDb(), () => {
      db.exec('DELETE FROM scan_history;');
      db.exec('DELETE FROM batches;');
      saveProductsInternal(SEED_PRODUCTS);
      saveBatchesInternal(SEED_BATCHES);
      setSettingRaw(db, RESERVED_IS_DEMO, true);
      markInitialized(db);
    });
    touchOwnerActivity();
    emitStateChange('bulk');
    return { ok: true, state: getAllState() };
  }

  function clearAllData() {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    withTransaction(getDb(), () => {
      db.exec(`
        DELETE FROM sale_items;
        DELETE FROM sales;
        DELETE FROM stock_purchases;
        DELETE FROM monthly_stats_archive;
        DELETE FROM batches;
        DELETE FROM products;
        DELETE FROM scan_history;
        DELETE FROM provider_mappings;
      `);
      setSettingRaw(db, RESERVED_IS_DEMO, false);
      markInitialized(db);
    });
    touchOwnerActivity();
    emitStateChange('bulk');
    return { ok: true, state: getAllState() };
  }

  function restoreJsonState(snapshot) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.products)) {
      return {
        ok: false,
        errorCode: 'INVALID_BACKUP',
        message: 'Invalid JSON backup payload',
      };
    }

    withTransaction(getDb(), () => {
      db.exec('DELETE FROM batches;');
      saveProductsInternal(snapshot.products);
      const validProductIds = new Set(
        db.prepare('SELECT id FROM products').all().map((r) => r.id)
      );
      const safeBatches = (Array.isArray(snapshot.batches) ? snapshot.batches : []).filter(
        (b) => b && validProductIds.has(String(b.productId || ''))
      );
      saveBatchesInternal(safeBatches);
      if (Array.isArray(snapshot.providerMappings)) {
        saveProviderMappingsInternal(snapshot.providerMappings);
      }
      if (snapshot.settings && typeof snapshot.settings === 'object') {
        saveSettingsInternal(snapshot.settings);
      }
      setSettingRaw(db, RESERVED_IS_DEMO, false);
      markInitialized(db);
    });
    touchOwnerActivity();
    emitStateChange('bulk');

    return { ok: true, state: getAllState() };
  }

  function getDemoFlag() {
    return Boolean(getSettingRaw(getDb(), RESERVED_IS_DEMO, false));
  }

  function setDemoFlag(isDemoData) {
    withTransaction(getDb(), () => {
      setSettingRaw(db, RESERVED_IS_DEMO, Boolean(isDemoData));
      markInitialized(db);
    });
    emitStateChange('bulk');
    return Boolean(isDemoData);
  }

  function getLastAutoBackupDate() {
    return getSettingRaw(getDb(), RESERVED_LAST_AUTO_BACKUP, '');
  }

  function setLastAutoBackupDate(dateStr) {
    setSettingRaw(getDb(), RESERVED_LAST_AUTO_BACKUP, String(dateStr || ''));
  }

  function buildProductCodeIndex(productList) {
    const byCode = new Map();
    const indexProduct = (prod) => {
      byCode.set(prod.code.toLowerCase(), prod);
      for (const alt of prod.altCodes || []) {
        if (alt) byCode.set(String(alt).toLowerCase(), prod);
      }
    };
    productList.forEach(indexProduct);
    return { byCode, indexProduct };
  }

  function findMatchedProduct(byCode, parsed) {
    let targetProduct = byCode.get(parsed.code.toLowerCase());
    if (!targetProduct) {
      for (const alt of parsed.altCodes) {
        targetProduct = byCode.get(alt.toLowerCase());
        if (targetProduct) break;
      }
    }
    return targetProduct || null;
  }

  /**
   * Read-only import preview sharing exact parsing and matching parity with importProductsUpsert.
   */
  function previewImportProducts(rows) {
    if (!Array.isArray(rows)) throw new TypeError('Import rows must be an array');
    const existingProducts = listProducts();
    const { byCode, indexProduct } = buildProductCodeIndex(existingProducts);

    let newCount = 0;
    let updateCount = 0;
    let customPreserved = 0;
    let invalidCount = 0;

    for (const raw of rows) {
      const parsed = parseImportRow(raw);
      if (!parsed.valid) {
        invalidCount++;
        continue;
      }
      const existing = findMatchedProduct(byCode, parsed);
      if (existing) {
        if (hasCustomOverride(existing)) customPreserved++;
        else updateCount++;
        indexProduct({ ...existing, providerPrice: parsed.providerPrice });
      } else {
        const simulated = {
          id: `sim-${newCount}`,
          code: parsed.code,
          altCodes: parsed.altCodes,
          providerPrice: parsed.providerPrice,
          customPrice: null,
        };
        indexProduct(simulated);
        newCount++;
      }
    }

    return { newCount, updateCount, customPreserved, invalidCount };
  }

  /**
   * Atomic CSV/Excel import upsert.
   * Strictly preserves existing custom_price, manual tags, and notes on updates.
   * Supports options.stockMode: 'keep' (default) | 'add' (restock mode).
   */
  function importProductsUpsert(rows, options = {}) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    if (!Array.isArray(rows)) throw new TypeError('Import rows must be an array');
    const updateExistingNames = Boolean(options.updateExistingNames);
    const stockMode = options.stockMode === 'add' ? 'add' : 'keep';
    const nowIso = new Date().toISOString();

    let newCount = 0;
    let updateCount = 0;
    let customPreserved = 0;
    let invalidCount = 0;

    withTransaction(getDb(), () => {
      const existingProducts = listProducts();
      const { byCode, indexProduct } = buildProductCodeIndex(existingProducts);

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
      const incBatchQtyStmt = db.prepare(`
        UPDATE batches SET qty = qty + ? WHERE id = ?
      `);
      const countActiveBatchesStmt = db.prepare(`
        SELECT COUNT(*) AS cnt FROM batches WHERE product_id = ? AND qty > 0
      `);

      for (const raw of rows) {
        const parsed = parseImportRow(raw);
        if (!parsed.valid) {
          invalidCount++;
          continue;
        }

        const {
          code,
          name,
          providerPrice,
          purchasePrice,
          dci,
          brand,
          tags,
          lot,
          expiryDate,
          serial,
          stockVal,
          notes,
          altCodes,
          format,
        } = parsed;

        let targetProduct = findMatchedProduct(byCode, parsed);
        let isExisting = false;

        if (targetProduct) {
          isExisting = true;
          updateExistingStmt.run(
            providerPrice,
            purchasePrice,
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
            purchasePrice: purchasePrice ?? targetProduct.purchasePrice,
            dci: dci || targetProduct.dci,
            name: updateExistingNames ? name : targetProduct.name,
            updatedAt: nowIso,
          };
          indexProduct(targetProduct);
        } else {
          const newId = makeId('p-imp');
          insertNewStmt.run(
            newId,
            code,
            JSON.stringify(altCodes),
            format,
            name,
            dci,
            brand,
            JSON.stringify(tags),
            purchasePrice,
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
            purchasePrice,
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

        let addedQty = 0;
        if ((lot || expiryDate) && stockVal > 0) {
          const existingBatch = lot
            ? findBatchByLotStmt.get(targetProduct.id, lot)
            : findBatchEmptyLotStmt.get(targetProduct.id, expiryDate);
          if (!existingBatch) {
            insertBatchStmt.run(makeId('b-imp'), targetProduct.id, lot, expiryDate, serial, stockVal);
            addedQty = stockVal;
          } else if (isExisting && stockMode === 'add') {
            incBatchQtyStmt.run(stockVal, existingBatch.id);
            addedQty = stockVal;
          }
        } else if (isExisting && stockMode === 'add' && !lot && !expiryDate && stockVal > 0) {
          const activeCnt = Number(countActiveBatchesStmt.get(targetProduct.id).cnt || 0);
          if (activeCnt === 0) {
            targetProduct = { ...targetProduct, stock: clampStockInt(targetProduct.stock) + stockVal };
            addedQty = stockVal;
          }
        }

        const syncedStock = syncProductStockInternal(targetProduct.id, targetProduct.stock);
        if (!isExisting) {
          addedQty = syncedStock;
        }
        if (addedQty > 0) {
          insertStockPurchaseInternal(db, {
            productId: targetProduct.id,
            code: targetProduct.code,
            name: targetProduct.name,
            qty: addedQty,
            unitCost: resolvePurchaseUnitCost(targetProduct),
            source: 'supplier_import',
            createdAt: nowIso,
          });
        }
        targetProduct = { ...targetProduct, stock: syncedStock };
        indexProduct(targetProduct);
      }

      setSettingRaw(db, RESERVED_IS_DEMO, false);
      markInitialized(db);
    });

    touchOwnerActivity();
    emitStateChange('bulk');
    return {
      ok: true,
      newCount,
      updateCount,
      customPreserved,
      invalidCount,
      state: getAllState(),
    };
  }

  function getPeriodStatistics(months, nowDate = new Date()) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    const validMonths = new Set([3, 6, 12]);
    if (typeof months !== 'number' || !Number.isInteger(months) || !validMonths.has(months)) {
      return {
        ok: false,
        errorCode: 'INVALID_PERIOD',
        message: 'Period must be 3, 6, or 12 months',
      };
    }

    const now = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
    const startDateObj = subtractLocalMonths(now, months);
    const endExclusiveObj = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const startIso = startDateObj.toISOString();
    const endIso = endExclusiveObj.toISOString();
    const database = getDb();

    // Query sales directly (never JOIN-inflated) for exact salesCount and salesTotal
    const salesRows = database
      .prepare('SELECT id, created_at, total FROM sales WHERE created_at >= ? AND created_at < ?')
      .all(startIso, endIso);
    // Query sale_items separately for unit totals and per-product breakdowns
    const saleItemRows = database
      .prepare(`
        SELECT si.product_id, si.code, si.name, si.qty, si.line_total, s.created_at
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        WHERE s.created_at >= ? AND s.created_at < ?
      `)
      .all(startIso, endIso);
    const purchaseRows = database
      .prepare('SELECT * FROM stock_purchases WHERE created_at >= ? AND created_at < ?')
      .all(startIso, endIso);

    const liveProductsMap = new Map();
    for (const p of database.prepare('SELECT id, code, name FROM products').all()) {
      liveProductsMap.set(p.id, p);
    }

    const monthlyMap = new Map();
    const getOrCreateMonth = (monthKey) => {
      let entry = monthlyMap.get(monthKey);
      if (!entry) {
        entry = {
          month: monthKey,
          salesCount: 0,
          salesUnits: 0,
          salesTotal: 0,
          purchasesCount: 0,
          purchasesUnits: 0,
          purchasesTotal: 0,
          net: 0,
        };
        monthlyMap.set(monthKey, entry);
      }
      return entry;
    };

    const productMap = new Map();
    const getOrCreateProduct = (row) => {
      const pid = row.product_id || null;
      const live = pid ? liveProductsMap.get(pid) : null;
      const rawCode = String(row.code || '').trim();
      const rawName = String(row.name || '').trim();
      const key = pid
        ? `id:${pid}`
        : rawCode
          ? `code:${rawCode.toLowerCase()}`
          : `name:${rawName.toLowerCase()}`;
      let entry = productMap.get(key);
      if (!entry) {
        entry = {
          key,
          productId: pid,
          code: live ? live.code : rawCode,
          name: live ? live.name : rawName,
          isDeleted: Boolean(!live),
          qtyBought: 0,
          totalBought: 0,
          avgBuyPrice: 0,
          qtySold: 0,
          totalSold: 0,
          avgSellPrice: 0,
          net: 0,
        };
        productMap.set(key, entry);
      }
      return entry;
    };

    const salesCount = salesRows.length;
    let totalSalesRevenue = 0;
    for (const s of salesRows) {
      const saleTotal = Number(s.total || 0);
      totalSalesRevenue = roundMoney(totalSalesRevenue + saleTotal);
      const m = getOrCreateMonth(formatLocalYearMonth(new Date(s.created_at)));
      m.salesCount += 1;
      m.salesTotal = roundMoney(m.salesTotal + saleTotal);
    }

    let totalSalesUnits = 0;
    for (const si of saleItemRows) {
      const qty = Number(si.qty || 0);
      const lineTotal = Number(si.line_total || 0);
      totalSalesUnits += qty;
      const m = getOrCreateMonth(formatLocalYearMonth(new Date(si.created_at)));
      m.salesUnits += qty;
      const p = getOrCreateProduct(si);
      p.qtySold += qty;
      p.totalSold = roundMoney(p.totalSold + lineTotal);
    }

    const purchasesCount = purchaseRows.length;
    let totalPurchasesUnits = 0;
    let totalPurchasesCost = 0;
    for (const sp of purchaseRows) {
      const qty = Number(sp.qty || 0);
      const lineTotal = Number(sp.line_total || 0);
      totalPurchasesUnits += qty;
      totalPurchasesCost = roundMoney(totalPurchasesCost + lineTotal);
      const m = getOrCreateMonth(formatLocalYearMonth(new Date(sp.created_at)));
      m.purchasesCount += 1;
      m.purchasesUnits += qty;
      m.purchasesTotal = roundMoney(m.purchasesTotal + lineTotal);
      const p = getOrCreateProduct(sp);
      p.qtyBought += qty;
      p.totalBought = roundMoney(p.totalBought + lineTotal);
    }

    const products = Array.from(productMap.values())
      .map((p) => ({
        ...p,
        avgBuyPrice: p.qtyBought > 0 ? roundMoney(p.totalBought / p.qtyBought) : 0,
        avgSellPrice: p.qtySold > 0 ? roundMoney(p.totalSold / p.qtySold) : 0,
        net: roundMoney(p.totalSold - p.totalBought),
      }))
      .sort(
        (a, b) =>
          b.totalSold - a.totalSold ||
          b.totalBought - a.totalBought ||
          a.name.localeCompare(b.name)
      );

    const monthlyBreakdown = Array.from(monthlyMap.values())
      .map((m) => ({
        ...m,
        net: roundMoney(m.salesTotal - m.purchasesTotal),
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const archivedMonths = database
      .prepare('SELECT * FROM monthly_stats_archive ORDER BY month DESC')
      .all()
      .map((r) => ({
        month: r.month,
        salesCount: Number(r.sales_count || 0),
        salesUnits: Number(r.sales_units || 0),
        salesTotal: Number(r.sales_total || 0),
        purchasesCount: Number(r.purchases_count || 0),
        purchasesUnits: Number(r.purchases_units || 0),
        purchasesTotal: Number(r.purchases_total || 0),
        archivedAt: r.archived_at,
      }));

    touchOwnerActivity();
    return {
      ok: true,
      months,
      startDate: formatLocalDateStamp(startDateObj),
      endDate: formatLocalDateStamp(now),
      summary: {
        salesCount,
        totalSalesUnits,
        totalSalesRevenue,
        purchasesCount,
        totalPurchasesUnits,
        totalPurchasesCost,
        netBalance: roundMoney(totalSalesRevenue - totalPurchasesCost),
      },
      products,
      monthlyBreakdown,
      archivedMonths,
    };
  }

  function countPrunableRecords(retentionMonths = 13, nowDate = new Date()) {
    const safeMonths = Math.max(13, Math.floor(Number(retentionMonths) || 13));
    const parsedNow = nowDate instanceof Date ? new Date(nowDate.getTime()) : new Date(nowDate);
    const now = Number.isNaN(parsedNow.getTime()) ? new Date() : parsedNow;
    const cutoffDateObj = subtractLocalMonths(now, safeMonths);
    const cutoffIso = cutoffDateObj.toISOString();
    const database = getDb();
    const salesCount = Number(
      database.prepare('SELECT COUNT(*) AS cnt FROM sales WHERE created_at < ?').get(cutoffIso).cnt || 0
    );
    const purchasesCount = Number(
      database
        .prepare('SELECT COUNT(*) AS cnt FROM stock_purchases WHERE created_at < ?')
        .get(cutoffIso).cnt || 0
    );
    return {
      retentionMonths: safeMonths,
      cutoffDate: formatLocalDateStamp(cutoffDateObj),
      cutoffIso,
      salesCount,
      purchasesCount,
    };
  }

  function getDatabaseStatsInternal(nowDate = new Date()) {
    const database = getDb();
    const dbSizeBytes = safeStatFileSize(dbPath);
    const walSizeBytes = safeStatFileSize(`${dbPath}-wal`);
    const countTable = (tableName) =>
      Number(database.prepare(`SELECT COUNT(*) AS cnt FROM ${tableName}`).get().cnt || 0);
    const oldestSaleRow = database.prepare('SELECT MIN(created_at) AS min_dt FROM sales').get();
    const oldestPurchaseRow = database
      .prepare('SELECT MIN(created_at) AS min_dt FROM stock_purchases')
      .get();
    const lastPruneRaw = getSettingRaw(database, RESERVED_LAST_PRUNE_AT, '');
    return {
      dbSizeBytes,
      walSizeBytes,
      totalSizeBytes: dbSizeBytes + walSizeBytes,
      counts: {
        products: countTable('products'),
        batches: countTable('batches'),
        sales: countTable('sales'),
        saleItems: countTable('sale_items'),
        stockPurchases: countTable('stock_purchases'),
        scanHistory: countTable('scan_history'),
        archivedMonths: countTable('monthly_stats_archive'),
      },
      oldestSaleDate: oldestSaleRow?.min_dt || null,
      oldestPurchaseDate: oldestPurchaseRow?.min_dt || null,
      lastPruneAt: lastPruneRaw || null,
      prunable: countPrunableRecords(13, nowDate),
    };
  }

  function getDatabaseStats(nowDate = new Date()) {
    if (!isOwnerUnlocked()) return ownerLockedFailure();
    touchOwnerActivity();
    return {
      ok: true,
      ...getDatabaseStatsInternal(nowDate),
    };
  }

  function pruneOldRecords({
    retentionMonths = 13,
    nowDate = new Date(),
    forceCompact = false,
    bypassAuth = false,
  } = {}) {
    if (!bypassAuth && !isOwnerUnlocked()) return ownerLockedFailure();
    const safeMonths = Math.max(13, Math.floor(Number(retentionMonths) || 13));
    const parsedNow = nowDate instanceof Date ? new Date(nowDate.getTime()) : new Date(nowDate);
    const now = Number.isNaN(parsedNow.getTime()) ? new Date() : parsedNow;
    const cutoffDateObj = subtractLocalMonths(now, safeMonths);
    const cutoffIso = cutoffDateObj.toISOString();
    const nowIso = now.toISOString();
    const database = getDb();

    let archivedMonthsCount = 0;
    let deletedSales = 0;
    let deletedPurchases = 0;
    let deletedScanHistory = 0;

    withTransaction(database, () => {
      // Read sales directly (no raw JOIN double-counting) for sales_count and sales_total
      const oldSales = database
        .prepare('SELECT id, created_at, total FROM sales WHERE created_at < ?')
        .all(cutoffIso);
      // Read sale_items separately alongside parent sale's created_at for exact monthly sales_units
      const oldSaleItems = database
        .prepare(`
          SELECT si.qty, s.created_at
          FROM sale_items si
          JOIN sales s ON s.id = si.sale_id
          WHERE s.created_at < ?
        `)
        .all(cutoffIso);
      const oldPurchases = database
        .prepare('SELECT created_at, qty, line_total FROM stock_purchases WHERE created_at < ?')
        .all(cutoffIso);

      const monthlyMap = new Map();
      const getOrCreate = (monthKey) => {
        let entry = monthlyMap.get(monthKey);
        if (!entry) {
          entry = {
            month: monthKey,
            salesCount: 0,
            salesUnits: 0,
            salesTotal: 0,
            purchasesCount: 0,
            purchasesUnits: 0,
            purchasesTotal: 0,
          };
          monthlyMap.set(monthKey, entry);
        }
        return entry;
      };

      for (const s of oldSales) {
        const m = getOrCreate(formatLocalYearMonth(new Date(s.created_at)));
        m.salesCount += 1;
        m.salesTotal = roundMoney(m.salesTotal + Number(s.total || 0));
      }
      for (const si of oldSaleItems) {
        const m = getOrCreate(formatLocalYearMonth(new Date(si.created_at)));
        m.salesUnits += Number(si.qty || 0);
      }
      for (const sp of oldPurchases) {
        const m = getOrCreate(formatLocalYearMonth(new Date(sp.created_at)));
        m.purchasesCount += 1;
        m.purchasesUnits += Number(sp.qty || 0);
        m.purchasesTotal = roundMoney(m.purchasesTotal + Number(sp.line_total || 0));
      }

      const upsertArchiveStmt = database.prepare(`
        INSERT INTO monthly_stats_archive (
          month, sales_count, sales_units, sales_total,
          purchases_count, purchases_units, purchases_total, archived_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(month) DO UPDATE SET
          sales_count = sales_count + excluded.sales_count,
          sales_units = sales_units + excluded.sales_units,
          sales_total = ROUND(sales_total + excluded.sales_total, 2),
          purchases_count = purchases_count + excluded.purchases_count,
          purchases_units = purchases_units + excluded.purchases_units,
          purchases_total = ROUND(purchases_total + excluded.purchases_total, 2),
          archived_at = excluded.archived_at
      `);

      for (const m of monthlyMap.values()) {
        upsertArchiveStmt.run(
          m.month,
          m.salesCount,
          m.salesUnits,
          m.salesTotal,
          m.purchasesCount,
          m.purchasesUnits,
          m.purchasesTotal,
          nowIso
        );
      }
      archivedMonthsCount = monthlyMap.size;

      deletedSales = Number(
        database.prepare('DELETE FROM sales WHERE created_at < ?').run(cutoffIso).changes || 0
      );
      deletedPurchases = Number(
        database
          .prepare('DELETE FROM stock_purchases WHERE created_at < ?')
          .run(cutoffIso).changes || 0
      );
      deletedScanHistory = pruneScanHistoryInternal(database);
      setSettingRaw(database, RESERVED_LAST_PRUNE_AT, nowIso);
      markInitialized(database);
    });

    let compacted = false;
    if (deletedSales > 0 || deletedPurchases > 0 || deletedScanHistory > 0 || forceCompact) {
      database.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      database.exec('VACUUM;');
      database.exec('PRAGMA optimize;');
      compacted = true;
    }

    if (!bypassAuth) {
      touchOwnerActivity();
    }
    emitStateChange('prune');

    return {
      ok: true,
      retentionMonths: safeMonths,
      cutoffDate: formatLocalDateStamp(cutoffDateObj),
      archivedMonthsCount,
      deletedSales,
      deletedPurchases,
      deletedScanHistory,
      compacted,
      stats: getDatabaseStatsInternal(now),
    };
  }

  function getAllState(clientId = activeClientId) {
    return {
      products: listProducts(),
      batches: listActiveBatches(),
      providerMappings: listProviderMappings(),
      scanHistory: listScanHistory(),
      settings: getSettings(),
      isDemoData: getDemoFlag(),
      ownerAuth: getOwnerAuthStatus(Date.now(), clientId),
      stateRev,
    };
  }

  return {
    dbPath,
    open,
    getDb,
    close,
    getAllState,
    runAsClient,
    getStateRev: () => stateRev,
    onStateChange: (listener) => {
      if (typeof listener === 'function') stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    notifyStateChange: (reason = 'external') => emitStateChange(reason),
    isOwnerPinSet,
    isOwnerUnlocked,
    touchOwnerActivity,
    getOwnerAuthStatus,
    setOwnerPin,
    unlockOwnerSession,
    lockOwnerSession,
    disableOwnerPin,
    setOwnerAutoLockMinutes,
    listProducts,
    saveProducts,
    upsertProduct,
    saveProductAtomic,
    deleteProduct,
    deleteProductAtomic,
    adjustProductStockAtomic,
    listBatches,
    saveBatches,
    addBatchAtomic,
    adjustBatchQtyAtomic,
    listProviderMappings,
    saveProviderMappings,
    listScanHistory,
    saveScanHistory,
    recordScanHistory,
    listSales,
    completeSale,
    getTodaySalesSummary,
    getPeriodStatistics,
    countPrunableRecords,
    getDatabaseStats,
    pruneOldRecords,
    getSettings,
    saveSettings,
    getDemoFlag,
    setDemoFlag,
    resetDemoData,
    clearAllData,
    restoreJsonState,
    getLastAutoBackupDate,
    setLastAutoBackupDate,
    previewImportProducts,
    importProductsUpsert,
  };
}
