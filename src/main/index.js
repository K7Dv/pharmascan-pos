import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, session, shell } from 'electron';
import {
  createBackup,
  DEFAULT_MAX_BACKUPS,
  formatDateStamp,
  listBackups,
  restoreFromBackup,
} from './backup.js';
import { createDatabaseController } from './database.js';
import { createLanClient, testLanConnection } from './lanClient.js';
import { createLanServer } from './lanServer.js';
import { createMachineConfigStore, getLocalLanAddresses } from './machineConfig.js';

const LOCAL_STATION_KEYS = new Set(['maxDelayMs', 'azertyFix', 'audioEnabled', 'autoAddToBasket']);
const LOCKED_STATION_KEYS = new Set(['maxDelayMs', 'azertyFix']);

let mainWindow = null;
let dbController = null;
let machineConfigStore = null;
let lanServer = null;
let lanClient = null;
let localStateUnsub = null;
let lanServerError = null;
let lastSharedSettings = null;
let dailyBackupTimer = null;

function getDbPath() {
  return path.join(app.getPath('userData'), 'pharmascan.db');
}

function getBackupDir() {
  return path.join(app.getPath('documents'), 'PharmaScan_Backups');
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send(channel, payload);
    } catch {
      // Ignore send errors during window teardown
    }
  }
}

function isClientMode() {
  return machineConfigStore ? machineConfigStore.get().lanMode === 'client' : false;
}

function hostOnlyFailure() {
  return {
    ok: false,
    errorCode: 'HOST_ONLY',
    message: 'Cette action est réservée au PC Principal.',
  };
}

function splitSharedAndLocal(settingsObj) {
  const sharedPatch = {};
  const localPatch = {};
  if (!settingsObj || typeof settingsObj !== 'object') {
    return { sharedPatch, localPatch };
  }
  for (const [key, value] of Object.entries(settingsObj)) {
    if (LOCAL_STATION_KEYS.has(key)) {
      localPatch[key] = value;
    } else {
      sharedPatch[key] = value;
    }
  }
  return { sharedPatch, localPatch };
}

function mergeWithLocalStationSettings(dbSettings) {
  const { sharedPatch } = splitSharedAndLocal(dbSettings || {});
  lastSharedSettings = { ...(lastSharedSettings || {}), ...sharedPatch };
  const stationSettings = machineConfigStore ? machineConfigStore.get().stationSettings : {};
  return { ...(dbSettings || {}), ...stationSettings };
}

function overlayLocalSettings(result) {
  if (
    result &&
    typeof result === 'object' &&
    result.state &&
    typeof result.state === 'object' &&
    result.state.settings
  ) {
    return {
      ...result,
      state: {
        ...result.state,
        settings: mergeWithLocalStationSettings(result.state.settings),
      },
    };
  }
  return result;
}

function getLanStatusPayload() {
  const cfg = machineConfigStore.get();
  if (cfg.lanMode === 'client') {
    const cStatus = lanClient
      ? lanClient.getStatus()
      : { state: 'idle', lastError: null, lastConnectedAt: null, hostUrl: '' };
    return {
      lanMode: 'client',
      state: cStatus.state || 'idle',
      port: cfg.lanPort,
      hostUrl: cStatus.hostUrl || '',
      connectedClients: 0,
      localAddresses: getLocalLanAddresses(),
      hostName: os.hostname(),
      lastError: cStatus.lastError || null,
      lastConnectedAt: cStatus.lastConnectedAt || null,
    };
  }
  if (cfg.lanMode === 'host') {
    const sInfo = lanServer ? lanServer.getInfo() : { running: false, port: cfg.lanPort, connectedClients: 0 };
    return {
      lanMode: 'host',
      state: sInfo.running ? 'hosting' : 'host_error',
      port: sInfo.port || cfg.lanPort,
      hostUrl: '',
      connectedClients: sInfo.connectedClients || 0,
      localAddresses: getLocalLanAddresses(),
      hostName: os.hostname(),
      lastError: lanServerError,
      lastConnectedAt: null,
    };
  }
  return {
    lanMode: 'standalone',
    state: 'standalone',
    port: cfg.lanPort,
    hostUrl: '',
    connectedClients: 0,
    localAddresses: getLocalLanAddresses(),
    hostName: os.hostname(),
    lastError: null,
    lastConnectedAt: null,
  };
}

function getLanConfigPayload(includeKey) {
  const cfg = machineConfigStore.get();
  return {
    ...cfg,
    pairingKey: includeKey ? cfg.pairingKey : '',
    localAddresses: getLocalLanAddresses(),
    hostName: os.hostname(),
    status: getLanStatusPayload(),
  };
}

function makeLanOfflineError() {
  const err = new Error('LAN client is not connected');
  err.code = 'LAN_OFFLINE';
  return err;
}

async function createBestEffortSafetyBackup(prefix) {
  if (!dbController || isClientMode() || !dbController.isOwnerUnlocked()) return;
  try {
    const db = dbController.getDb();
    const productCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM products').get()?.cnt || 0);
    const salesCount = Number(db.prepare('SELECT COUNT(*) AS cnt FROM sales').get()?.cnt || 0);
    if (productCount === 0 && salesCount === 0) return;
    await createBackup(db, getBackupDir(), {
      prefix,
      includeTime: true,
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
  } catch (err) {
    console.warn(`[PharmaScan] Pre-action safety backup (${prefix}) failed:`, err);
  }
}

async function callDb(method, args = []) {
  let res;
  if (isClientMode()) {
    if (!lanClient) {
      throw makeLanOfflineError();
    }
    res = await lanClient.callRpc(method, args);
  } else {
    if (!dbController) {
      throw new Error('Database is not open');
    }
    res = dbController[method](...args);
  }

  if (method === 'getAllState' && res && typeof res === 'object' && res.settings) {
    return {
      ...res,
      settings: mergeWithLocalStationSettings(res.settings),
    };
  }
  if (method === 'getSettings' && res && typeof res === 'object') {
    return mergeWithLocalStationSettings(res);
  }
  return overlayLocalSettings(res);
}

async function getCurrentOwnerAuthStatus() {
  if (isClientMode()) {
    if (!lanClient) {
      throw makeLanOfflineError();
    }
    return await lanClient.callRpc('getOwnerAuthStatus', []);
  }
  return dbController.getOwnerAuthStatus();
}

async function canModifyLanConfig() {
  if (isClientMode()) {
    if (lanClient && lanClient.getStatus().state === 'connected') {
      try {
        const ownerAuth = await lanClient.callRpc('getOwnerAuthStatus', []);
        if (ownerAuth?.hasPin && !ownerAuth.unlocked) {
          return { allowed: false, ownerAuth };
        }
      } catch {
        // Offline / unreachable / unauthorized recovery path
        return { allowed: true, ownerAuth: null };
      }
    }
    return { allowed: true, ownerAuth: null };
  }
  const ownerAuth = dbController ? dbController.getOwnerAuthStatus() : { hasPin: false, unlocked: true };
  if (ownerAuth.hasPin && !ownerAuth.unlocked) {
    return { allowed: false, ownerAuth };
  }
  return { allowed: true, ownerAuth };
}

async function runDailyBackupIfNeeded() {
  if (!dbController || isClientMode()) return;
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
  if (!dbController || isClientMode()) return;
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

function clearBackupTimer() {
  if (dailyBackupTimer) {
    clearInterval(dailyBackupTimer);
    dailyBackupTimer = null;
  }
}

async function applyLanMode() {
  if (localStateUnsub) {
    localStateUnsub();
    localStateUnsub = null;
  }
  if (lanClient) {
    lanClient.stop();
    lanClient = null;
  }
  if (lanServer) {
    try {
      await lanServer.stop();
    } catch (err) {
      console.error('[PharmaScan] Failed to stop LAN server:', err);
    }
    lanServer = null;
  }
  lanServerError = null;
  clearBackupTimer();

  const cfg = machineConfigStore.get();

  if (cfg.lanMode === 'client') {
    if (dbController) {
      dbController.close();
      dbController = null;
    }
    lastSharedSettings = null;
    lanClient = createLanClient({
      getConfig: () => machineConfigStore.get(),
      onStatusChange: () => {
        sendToRenderer('pharma:lan:statusChanged', getLanStatusPayload());
      },
      onStateEvent: (ev) => {
        sendToRenderer('pharma:lan:stateChanged', ev);
      },
    });
    lanClient.startEvents();
  } else {
    if (!dbController) {
      dbController = createDatabaseController({ dbPath: getDbPath(), isPackaged: app.isPackaged });
      dbController.open();
    }
    if (cfg.lanMode === 'host') {
      localStateUnsub = dbController.onStateChange((ev) => {
        sendToRenderer('pharma:lan:stateChanged', { type: 'state', ...ev });
      });
      lanServer = createLanServer({
        dbController,
        getPairingKey: () => machineConfigStore.get().pairingKey,
        host: '0.0.0.0',
        port: cfg.lanPort,
        onClientsChange: () => {
          sendToRenderer('pharma:lan:statusChanged', getLanStatusPayload());
        },
      });
      try {
        await lanServer.start();
      } catch (err) {
        console.error('[PharmaScan] Failed to start LAN server:', err);
        lanServerError =
          err?.code === 'EADDRINUSE'
            ? `Le port ${cfg.lanPort} est déjà utilisé par une autre application. Choisissez un autre port dans Paramètres Réseau.`
            : err?.message || 'Impossible de démarrer le serveur LAN';
      }
    }

    runDailyBackupIfNeeded()
      .then(() => runAutoPruneIfNeeded())
      .catch((err) => console.error('[PharmaScan] Background maintenance failed:', err));

    dailyBackupTimer = setInterval(() => {
      runDailyBackupIfNeeded().catch((err) =>
        console.error('[PharmaScan] Scheduled backup failed:', err)
      );
    }, 60 * 60 * 1000);
  }

  sendToRenderer('pharma:lan:statusChanged', getLanStatusPayload());
}

function registerIpcHandlers() {
  ipcMain.handle('pharma:state:getAll', () => callDb('getAllState', []));

  ipcMain.handle('pharma:products:list', () => callDb('listProducts', []));
  ipcMain.handle('pharma:products:save', (_e, items) => callDb('saveProducts', [items]));
  ipcMain.handle('pharma:products:upsert', (_e, product) => callDb('upsertProduct', [product]));
  ipcMain.handle('pharma:products:saveAtomic', (_e, product, options) =>
    callDb('saveProductAtomic', [product, options || {}])
  );
  ipcMain.handle('pharma:products:delete', (_e, id) => callDb('deleteProduct', [id]));
  ipcMain.handle('pharma:products:deleteAtomic', (_e, id) => callDb('deleteProductAtomic', [id]));
  ipcMain.handle('pharma:products:adjustStock', (_e, productId, delta) =>
    callDb('adjustProductStockAtomic', [productId, delta])
  );
  ipcMain.handle('pharma:products:previewImport', (_e, rows) =>
    callDb('previewImportProducts', [rows])
  );
  ipcMain.handle('pharma:products:importUpsert', (_e, rows, options) =>
    callDb('importProductsUpsert', [rows, options || {}])
  );

  ipcMain.handle('pharma:batches:list', () => callDb('listBatches', []));
  ipcMain.handle('pharma:batches:save', (_e, items) => callDb('saveBatches', [items]));
  ipcMain.handle('pharma:batches:add', (_e, productId, batchData) =>
    callDb('addBatchAtomic', [productId, batchData])
  );
  ipcMain.handle('pharma:batches:adjustQty', (_e, batchId, delta) =>
    callDb('adjustBatchQtyAtomic', [batchId, delta])
  );

  ipcMain.handle('pharma:mappings:list', () => callDb('listProviderMappings', []));
  ipcMain.handle('pharma:mappings:save', (_e, items) => callDb('saveProviderMappings', [items]));

  ipcMain.handle('pharma:sales:list', () => callDb('listSales', []));
  ipcMain.handle('pharma:sales:recent', (_e, limit) => callDb('listSales', [limit]));
  ipcMain.handle('pharma:sales:complete', (_e, payload) => callDb('completeSale', [payload]));
  ipcMain.handle('pharma:sales:todaySummary', (_e, localDateStr) =>
    callDb('getTodaySalesSummary', [localDateStr])
  );
  ipcMain.handle('pharma:stats:period', (_e, months) =>
    callDb('getPeriodStatistics', [months])
  );

  ipcMain.handle('pharma:history:list', () => callDb('listScanHistory', []));
  ipcMain.handle('pharma:history:save', (_e, items) => callDb('saveScanHistory', [items]));
  ipcMain.handle('pharma:history:record', (_e, entry) => callDb('recordScanHistory', [entry]));

  ipcMain.handle('pharma:settings:get', () => callDb('getSettings', []));
  ipcMain.handle('pharma:settings:save', async (_e, settings) => {
    const { sharedPatch, localPatch } = splitSharedAndLocal(settings);
    const currentStation = machineConfigStore.get().stationSettings;

    const anyLocalChanged = Object.keys(localPatch).some((k) => localPatch[k] !== currentStation[k]);
    let lockedLocalChanged = false;
    for (const key of LOCKED_STATION_KEYS) {
      if (key in localPatch && localPatch[key] !== currentStation[key]) {
        lockedLocalChanged = true;
        break;
      }
    }

    let sharedChanged = false;
    if (Object.keys(sharedPatch).length > 0) {
      if (lastSharedSettings === null) {
        sharedChanged = true;
      } else {
        for (const [k, v] of Object.entries(sharedPatch)) {
          if (lastSharedSettings[k] !== v) {
            sharedChanged = true;
            break;
          }
        }
      }
    }

    // Client opened Settings offline before first sync: persist unlocked local changes only
    if (isClientMode() && lastSharedSettings === null && anyLocalChanged && !lockedLocalChanged) {
      machineConfigStore.update({ stationSettings: localPatch });
      return {
        ...machineConfigStore.get().stationSettings,
      };
    }

    if (lockedLocalChanged && !sharedChanged) {
      const ownerAuth = await getCurrentOwnerAuthStatus();
      if (ownerAuth?.hasPin && !ownerAuth.unlocked) {
        return {
          ok: false,
          errorCode: 'OWNER_LOCKED',
          message: 'Owner PIN required to change counter settings',
          ownerAuth,
        };
      }
    }

    if (sharedChanged) {
      if (isClientMode() && !lanClient) {
        throw makeLanOfflineError();
      }
      const dbRes = isClientMode()
        ? await lanClient.callRpc('saveSettings', [sharedPatch])
        : dbController.saveSettings(sharedPatch);
      if (dbRes && typeof dbRes === 'object' && dbRes.ok === false && dbRes.errorCode === 'OWNER_LOCKED') {
        return dbRes;
      }
      if (dbRes && typeof dbRes === 'object' && dbRes.ok !== false) {
        const { sharedPatch: savedShared } = splitSharedAndLocal(dbRes);
        lastSharedSettings = { ...(lastSharedSettings || {}), ...savedShared };
      }
    }

    if (Object.keys(localPatch).length > 0) {
      machineConfigStore.update({ stationSettings: localPatch });
    }

    return {
      ...(lastSharedSettings || {}),
      ...machineConfigStore.get().stationSettings,
    };
  });

  ipcMain.handle('pharma:auth:status', () => callDb('getOwnerAuthStatus', []));
  ipcMain.handle('pharma:auth:setPin', (_e, payload) => callDb('setOwnerPin', [payload || {}]));
  ipcMain.handle('pharma:auth:unlock', (_e, pin) => callDb('unlockOwnerSession', [pin]));
  ipcMain.handle('pharma:auth:lock', () => callDb('lockOwnerSession', []));
  ipcMain.handle('pharma:auth:disablePin', (_e, currentPin) =>
    callDb('disableOwnerPin', [currentPin])
  );
  ipcMain.handle('pharma:auth:setAutoLock', (_e, minutes) =>
    callDb('setOwnerAutoLockMinutes', [minutes])
  );

  ipcMain.handle('pharma:meta:setDemo', async (_e, isDemoData) => ({
    isDemoData: await callDb('setDemoFlag', [isDemoData]),
  }));
  ipcMain.handle('pharma:meta:resetDemo', async () => {
    if (isClientMode()) return hostOnlyFailure();
    await createBestEffortSafetyBackup('pharmascan-pre-reset');
    return overlayLocalSettings(dbController.resetDemoData());
  });
  ipcMain.handle('pharma:meta:clearAll', async () => {
    if (isClientMode()) return hostOnlyFailure();
    await createBestEffortSafetyBackup('pharmascan-pre-clear');
    return overlayLocalSettings(dbController.clearAllData());
  });

  ipcMain.handle('pharma:backup:dir', () => (isClientMode() ? '' : getBackupDir()));
  ipcMain.handle('pharma:backup:list', () => (isClientMode() ? [] : listBackups(getBackupDir())));
  ipcMain.handle('pharma:backup:openDir', async () => {
    if (isClientMode()) return hostOnlyFailure();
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
    if (isClientMode()) return hostOnlyFailure();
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
  ipcMain.handle('pharma:backup:restoreJson', async (_e, snapshot) => {
    if (isClientMode()) return hostOnlyFailure();
    await createBestEffortSafetyBackup('pharmascan-pre-restore-json');
    return overlayLocalSettings(dbController.restoreJsonState(snapshot));
  });
  ipcMain.handle('pharma:db:stats', () => callDb('getDatabaseStats', []));
  ipcMain.handle('pharma:db:prune', async (_e, options = {}) => {
    if (isClientMode()) return hostOnlyFailure();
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
    if (isClientMode()) return hostOnlyFailure();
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
        title: 'Restaurer une sauvegarde SQLite PharmaScan',
        defaultPath: backupDir,
        properties: ['openFile'],
        filters: [
          { name: 'Base de données SQLite', extensions: ['db', 'sqlite', 'sqlite3'] },
          { name: 'Tous les fichiers', extensions: ['*'] },
        ],
      });
      if (selection.canceled || !selection.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      sourcePath = selection.filePaths[0];
    }

    const res = await restoreFromBackup({
      sourcePath,
      dbPath: dbController.dbPath,
      backupDir: getBackupDir(),
      getDb: () => dbController.getDb(),
      closeDb: () => dbController.close(),
      reopenDb: () => dbController.open(),
      getAllState: () => dbController.getAllState(),
      maxKeep: DEFAULT_MAX_BACKUPS,
    });
    if (res?.ok) {
      dbController.notifyStateChange('restore');
    }
    return overlayLocalSettings(res);
  });

  ipcMain.handle('pharma:clipboard:write', (_e, text) => {
    clipboard.writeText(String(text ?? ''));
    return { ok: true };
  });

  // LAN Management IPC Handlers
  ipcMain.handle('pharma:lan:getConfig', async () => {
    let includeKey = true;
    if (isClientMode()) {
      if (lanClient && lanClient.getStatus().state === 'connected') {
        try {
          const auth = await lanClient.callRpc('getOwnerAuthStatus', []);
          includeKey = !(auth?.hasPin && !auth.unlocked);
        } catch {
          // Offline / disconnected recovery: allow viewing/editing pairing key
          includeKey = true;
        }
      } else {
        includeKey = true;
      }
    } else if (dbController) {
      const auth = dbController.getOwnerAuthStatus();
      includeKey = !(auth?.hasPin && !auth.unlocked);
    }
    return getLanConfigPayload(includeKey);
  });

  ipcMain.handle('pharma:lan:getStatus', () => getLanStatusPayload());

  ipcMain.handle('pharma:lan:updateConfig', async (_e, patch = {}) => {
    const check = await canModifyLanConfig();
    if (!check.allowed) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: check.ownerAuth,
      };
    }
    try {
      machineConfigStore.update(patch);
    } catch (err) {
      return {
        ok: false,
        errorCode: 'INVALID_CONFIG',
        message: err?.message || 'Configuration LAN invalide',
      };
    }
    await applyLanMode();
    return {
      ok: true,
      config: getLanConfigPayload(true),
      status: getLanStatusPayload(),
    };
  });

  ipcMain.handle('pharma:lan:regenerateKey', async () => {
    if (isClientMode()) return hostOnlyFailure();
    const check = await canModifyLanConfig();
    if (!check.allowed) {
      return {
        ok: false,
        errorCode: 'OWNER_LOCKED',
        message: 'Owner PIN required',
        ownerAuth: check.ownerAuth,
      };
    }
    machineConfigStore.regeneratePairingKey();
    await applyLanMode();
    return {
      ok: true,
      config: getLanConfigPayload(true),
      status: getLanStatusPayload(),
    };
  });

  ipcMain.handle('pharma:lan:testConnection', async (_e, payload = {}) => {
    const cfg = machineConfigStore.get();
    return await testLanConnection({
      hostAddress: payload?.hostAddress !== undefined ? payload.hostAddress : cfg.hostAddress,
      port: payload?.port !== undefined ? Number(payload.port) : cfg.lanPort,
      pairingKey: payload?.pairingKey !== undefined ? payload.pairingKey : cfg.pairingKey,
      clientId: cfg.clientId,
    });
  });

  ipcMain.handle('pharma:lan:reconnect', () => {
    if (isClientMode() && lanClient) {
      lanClient.stop();
      lanClient.startEvents();
    }
    return getLanStatusPayload();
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
    const machineConfigPath = path.join(app.getPath('userData'), 'machine-config.json');
    const configExisted = fs.existsSync(machineConfigPath);
    machineConfigStore = createMachineConfigStore({ configPath: machineConfigPath });
    const cfg = machineConfigStore.load();

    if (cfg.lanMode !== 'client') {
      dbController = createDatabaseController({ dbPath: getDbPath(), isPackaged: app.isPackaged });
      dbController.open();
      if (!configExisted) {
        const legacy = dbController.getSettings();
        machineConfigStore.update({
          stationSettings: {
            maxDelayMs: legacy.maxDelayMs,
            azertyFix: legacy.azertyFix,
            audioEnabled: legacy.audioEnabled,
          },
        });
      }
    }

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

    await applyLanMode();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('before-quit', () => {
    clearBackupTimer();
    if (localStateUnsub) {
      localStateUnsub();
      localStateUnsub = null;
    }
    if (lanClient) {
      lanClient.stop();
      lanClient = null;
    }
    if (lanServer) {
      lanServer.stop().catch(() => {});
      lanServer = null;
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
