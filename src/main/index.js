import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import {
  createBackup,
  DEFAULT_MAX_BACKUPS,
  formatDateStamp,
  listBackups,
  restoreFromBackup,
} from './backup.js';
import { createDatabaseController } from './database.js';

let mainWindow = null;
let dbController = null;
let dailyBackupTimer = null;

function getBackupDir() {
  return path.join(app.getPath('documents'), 'PharmaScan_Backups');
}

async function runDailyBackupIfNeeded() {
  if (!dbController) return;
  try {
    const today = formatDateStamp(new Date());
    const backupDir = getBackupDir();
    const lastDate = dbController.getLastAutoBackupDate();
    if (lastDate === today && fs.existsSync(path.join(backupDir, `pharmascan-${today}.db`))) {
      return;
    }
    const result = await createBackup(dbController.getDb(), backupDir, {
      prefix: 'pharmascan',
      includeTime: false,
      skipIfExists: true,
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
    if (result.ok) {
      dbController.setLastAutoBackupDate(today);
    }
  } catch (err) {
    console.error('[PharmaScan] Daily auto-backup failed:', err);
  }
}

async function runAutoPruneIfNeeded() {
  if (!dbController) return;
  try {
    const prunable = dbController.countPrunableRecords(13);
    if (prunable.salesCount <= 0 && prunable.purchasesCount <= 0) {
      return;
    }
    const safety = await createBackup(dbController.getDb(), getBackupDir(), {
      prefix: 'pharmascan-pre-prune',
      includeTime: true,
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
    if (!safety?.ok) {
      console.error('[PharmaScan] Pre-prune safety backup failed; skipping auto-prune.');
      return;
    }
    dbController.pruneOldRecords({ retentionMonths: 13, bypassAuth: true });
  } catch (err) {
    console.error('[PharmaScan] Startup auto-prune failed:', err);
  }
}

function registerIpcHandlers() {
  ipcMain.handle('pharma:state:getAll', () => dbController.getAllState());

  ipcMain.handle('pharma:products:list', () => dbController.listProducts());
  ipcMain.handle('pharma:products:save', (_e, items) => dbController.saveProducts(items));
  ipcMain.handle('pharma:products:upsert', (_e, product) => dbController.upsertProduct(product));
  ipcMain.handle('pharma:products:saveAtomic', (_e, product, options) =>
    dbController.saveProductAtomic(product, options || {})
  );
  ipcMain.handle('pharma:products:delete', (_e, id) => dbController.deleteProduct(id));
  ipcMain.handle('pharma:products:deleteAtomic', (_e, id) => dbController.deleteProductAtomic(id));
  ipcMain.handle('pharma:products:adjustStock', (_e, productId, delta) =>
    dbController.adjustProductStockAtomic(productId, delta)
  );
  ipcMain.handle('pharma:products:previewImport', (_e, rows) =>
    dbController.previewImportProducts(rows)
  );
  ipcMain.handle('pharma:products:importUpsert', (_e, rows, options) =>
    dbController.importProductsUpsert(rows, options || {})
  );

  ipcMain.handle('pharma:batches:list', () => dbController.listBatches());
  ipcMain.handle('pharma:batches:save', (_e, items) => dbController.saveBatches(items));
  ipcMain.handle('pharma:batches:add', (_e, productId, batchData) =>
    dbController.addBatchAtomic(productId, batchData)
  );
  ipcMain.handle('pharma:batches:adjustQty', (_e, batchId, delta) =>
    dbController.adjustBatchQtyAtomic(batchId, delta)
  );

  ipcMain.handle('pharma:mappings:list', () => dbController.listProviderMappings());
  ipcMain.handle('pharma:mappings:save', (_e, items) => dbController.saveProviderMappings(items));

  ipcMain.handle('pharma:sales:list', () => dbController.listSales());
  ipcMain.handle('pharma:sales:recent', (_e, limit) => dbController.listSales(limit));
  ipcMain.handle('pharma:sales:complete', (_e, payload) => dbController.completeSale(payload));
  ipcMain.handle('pharma:sales:todaySummary', (_e, localDateStr) =>
    dbController.getTodaySalesSummary(localDateStr)
  );
  ipcMain.handle('pharma:stats:period', (_e, months) =>
    dbController.getPeriodStatistics(months)
  );

  ipcMain.handle('pharma:history:list', () => dbController.listScanHistory());
  ipcMain.handle('pharma:history:save', (_e, items) => dbController.saveScanHistory(items));
  ipcMain.handle('pharma:history:record', (_e, entry) => dbController.recordScanHistory(entry));

  ipcMain.handle('pharma:settings:get', () => dbController.getSettings());
  ipcMain.handle('pharma:settings:save', (_e, settings) => dbController.saveSettings(settings));
  ipcMain.handle('pharma:auth:status', () => dbController.getOwnerAuthStatus());
  ipcMain.handle('pharma:auth:setPin', (_e, payload) => dbController.setOwnerPin(payload || {}));
  ipcMain.handle('pharma:auth:unlock', (_e, pin) => dbController.unlockOwnerSession(pin));
  ipcMain.handle('pharma:auth:lock', () => dbController.lockOwnerSession());
  ipcMain.handle('pharma:auth:disablePin', (_e, currentPin) =>
    dbController.disableOwnerPin(currentPin)
  );
  ipcMain.handle('pharma:auth:setAutoLock', (_e, minutes) =>
    dbController.setOwnerAutoLockMinutes(minutes)
  );
  ipcMain.handle('pharma:meta:setDemo', (_e, isDemoData) => ({
    isDemoData: dbController.setDemoFlag(isDemoData),
  }));
  ipcMain.handle('pharma:meta:resetDemo', () => dbController.resetDemoData());
  ipcMain.handle('pharma:meta:clearAll', () => dbController.clearAllData());

  ipcMain.handle('pharma:backup:dir', () => getBackupDir());
  ipcMain.handle('pharma:backup:list', () => listBackups(getBackupDir()));
  ipcMain.handle('pharma:backup:openDir', async () => {
    if (!dbController.isOwnerUnlocked()) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: dbController.getOwnerAuthStatus(),
      };
    }
    const dir = getBackupDir();
    fs.mkdirSync(dir, { recursive: true });
    return await shell.openPath(dir);
  });
  ipcMain.handle('pharma:backup:now', async () => {
    if (!dbController.isOwnerUnlocked()) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: dbController.getOwnerAuthStatus(),
      };
    }
    return await createBackup(dbController.getDb(), getBackupDir(), {
      prefix: 'pharmascan-manual',
      includeTime: true,
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
  });
  ipcMain.handle('pharma:backup:restoreJson', (_e, snapshot) =>
    dbController.restoreJsonState(snapshot)
  );
  ipcMain.handle('pharma:db:stats', () => dbController.getDatabaseStats());
  ipcMain.handle('pharma:db:prune', async (_e, options = {}) => {
    if (!dbController.isOwnerUnlocked()) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: dbController.getOwnerAuthStatus(),
      };
    }
    const safeMonths = Math.max(13, Math.floor(Number(options?.retentionMonths) || 13));
    const prunable = dbController.countPrunableRecords(safeMonths);
    let safety = null;
    if (prunable.salesCount > 0 || prunable.purchasesCount > 0) {
      safety = await createBackup(dbController.getDb(), getBackupDir(), {
        prefix: 'pharmascan-pre-prune',
        includeTime: true,
        maxKeep: DEFAULT_MAX_BACKUPS,
      });
      if (!safety?.ok) {
        return {
          ok: false,
          errorCode: 'BACKUP_FAILED',
          message: safety?.error || 'Could not create pre-prune safety backup',
        };
      }
    }
    const res = dbController.pruneOldRecords({
      retentionMonths: safeMonths,
      forceCompact: Boolean(options?.forceCompact),
      bypassAuth: false,
    });
    return { ...res, safetyBackup: safety?.fileName || null };
  });
  ipcMain.handle('pharma:backup:restore', async (_e, explicitPath) => {
    if (!dbController.isOwnerUnlocked()) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: dbController.getOwnerAuthStatus(),
      };
    }
    let sourcePath = typeof explicitPath === 'string' && explicitPath.trim() ? explicitPath.trim() : '';
    if (!sourcePath) {
      const backupDir = getBackupDir();
      fs.mkdirSync(backupDir, { recursive: true });
      const selection = await dialog.showOpenDialog(mainWindow, {
        title: 'Restore PharmaScan SQLite Backup',
        defaultPath: backupDir,
        properties: ['openFile'],
        filters: [
          { name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      sourcePath = selection.filePaths[0];
    }

    return await restoreFromBackup({
      sourcePath,
      dbPath: dbController.dbPath,
      backupDir: getBackupDir(),
      getDb: () => dbController.getDb(),
      closeDb: () => dbController.close(),
      reopenDb: () => dbController.open(),
      getAllState: () => dbController.getAllState(),
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, '../../build/icon.ico');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#F8FAFC',
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const dbPath = path.join(app.getPath('userData'), 'pharmascan.db');
    dbController = createDatabaseController({ dbPath, isPackaged: app.isPackaged });
    dbController.open();

    registerIpcHandlers();
    const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (!devServerUrl) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:;",
          ],
        },
      });
    });
  }

  createWindow();

    await runDailyBackupIfNeeded();
    await runAutoPruneIfNeeded();
    dailyBackupTimer = setInterval(() => {
      runDailyBackupIfNeeded();
    }, 60 * 60 * 1000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('before-quit', () => {
    if (dailyBackupTimer) {
      clearInterval(dailyBackupTimer);
      dailyBackupTimer = null;
    }
    if (dbController) {
      dbController.close();
      dbController = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
