import fs from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const REQUIRED_TABLES = ['products', 'batches', 'provider_mappings', 'settings'];
export const DEFAULT_MAX_BACKUPS = 30;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateStamp(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatDateTimeStamp(date = new Date()) {
  return `${formatDateStamp(date)}_${pad2(date.getHours())}-${pad2(date.getMinutes())}-${pad2(date.getSeconds())}`;
}

export function listBackups(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  const entries = fs.readdirSync(backupDir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.db')) continue;
    const filePath = path.join(backupDir, entry.name);
    const stat = fs.statSync(filePath);
    files.push({
      fileName: entry.name,
      filePath,
      size: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      mtimeMs: stat.mtimeMs,
    });
  }
  return files
    .sort((a, b) => (b.mtimeMs !== a.mtimeMs ? b.mtimeMs - a.mtimeMs : b.fileName.localeCompare(a.fileName)))
    .map(({ mtimeMs: _mtimeMs, ...rest }) => rest);
}

export function pruneBackups(backupDir, maxKeep = DEFAULT_MAX_BACKUPS) {
  const backups = listBackups(backupDir);
  const removed = [];
  for (let i = maxKeep; i < backups.length; i++) {
    try {
      fs.unlinkSync(backups[i].filePath);
      removed.push(backups[i].fileName);
    } catch {
      // Ignore deletion errors on locked files
    }
  }
  return { kept: Math.min(backups.length, maxKeep), removed };
}

function resolveUniqueBackupPath(backupDir, baseName) {
  let candidate = path.join(backupDir, `${baseName}.db`);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(backupDir, `${baseName}-${counter}.db`);
    counter++;
  }
  return candidate;
}

export async function createBackup(
  db,
  backupDir,
  { prefix = 'pharmascan', date = new Date(), includeTime = false, skipIfExists = false, maxKeep = DEFAULT_MAX_BACKUPS } = {}
) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = includeTime ? formatDateTimeStamp(date) : formatDateStamp(date);
  const baseName = `${prefix}-${stamp}`;
  const targetPath = skipIfExists ? path.join(backupDir, `${baseName}.db`) : resolveUniqueBackupPath(backupDir, baseName);

  if (skipIfExists && fs.existsSync(targetPath)) {
    const existing = listBackups(backupDir);
    const stat = fs.statSync(targetPath);
    return {
      ok: true,
      created: false,
      skipped: true,
      fileName: path.basename(targetPath),
      filePath: targetPath,
      size: stat.size,
      count: existing.length,
    };
  }

  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await backup(db, tmpPath, { rate: 100 });
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }

  pruneBackups(backupDir, maxKeep);
  const stat = fs.statSync(targetPath);
  const remaining = listBackups(backupDir);
  return {
    ok: true,
    created: true,
    skipped: false,
    fileName: path.basename(targetPath),
    filePath: targetPath,
    size: stat.size,
    count: remaining.length,
  };
}

export function validateBackupFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Selected backup file does not exist.');
  }
  let testDb = null;
  try {
    testDb = new DatabaseSync(filePath, { readOnly: true });
    const integrity = testDb.prepare('PRAGMA integrity_check;').get();
    if (!integrity || String(Object.values(integrity)[0]).toLowerCase() !== 'ok') {
      throw new Error('Backup file failed SQLite integrity check.');
    }
    const tables = new Set(
      testDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table';")
        .all()
        .map((r) => r.name)
    );
    const missing = REQUIRED_TABLES.filter((t) => !tables.has(t));
    if (missing.length > 0) {
      throw new Error(`Backup file is missing required tables: ${missing.join(', ')}`);
    }
    return true;
  } finally {
    if (testDb) testDb.close();
  }
}

function removeWalSidecars(dbPath) {
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    try {
      if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
    } catch {
      // Ignore missing sidecar cleanup errors
    }
  }
}

export async function restoreFromBackup({
  sourcePath,
  dbPath,
  backupDir,
  getDb,
  closeDb,
  reopenDb,
  getAllState,
  maxKeep = DEFAULT_MAX_BACKUPS,
}) {
  validateBackupFile(sourcePath);

  const safety = await createBackup(getDb(), backupDir, {
    prefix: 'pharmascan-pre-restore',
    includeTime: true,
    maxKeep,
  });

  const tempRestorePath = `${dbPath}.restore.tmp`;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.copyFileSync(sourcePath, tempRestorePath);

  closeDb();
  try {
    removeWalSidecars(dbPath);
    fs.renameSync(tempRestorePath, dbPath);
    reopenDb();
  } catch (err) {
    try {
      if (fs.existsSync(tempRestorePath)) fs.unlinkSync(tempRestorePath);
    } catch {
      // Ignore cleanup error
    }
    // Attempt to recover using the safety backup or original file
    try {
      removeWalSidecars(dbPath);
      if (fs.existsSync(safety.filePath) && !fs.existsSync(dbPath)) {
        fs.copyFileSync(safety.filePath, dbPath);
      }
      reopenDb();
    } catch {
      // Bubble original error
    }
    throw err;
  }

  return {
    ok: true,
    restoredFrom: path.basename(sourcePath),
    safetyBackup: safety.fileName,
    state: getAllState(),
  };
}
