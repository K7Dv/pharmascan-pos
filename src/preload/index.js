const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pharmaAPI', {
  // State
  getAllState: () => ipcRenderer.invoke('pharma:state:getAll'),

  // Products
  listProducts: () => ipcRenderer.invoke('pharma:products:list'),
  saveProducts: (items) => ipcRenderer.invoke('pharma:products:save', items),
  upsertProduct: (product) => ipcRenderer.invoke('pharma:products:upsert', product),
  saveProductAtomic: (product, options) =>
    ipcRenderer.invoke('pharma:products:saveAtomic', product, options),
  deleteProduct: (id) => ipcRenderer.invoke('pharma:products:delete', id),
  deleteProductAtomic: (id) => ipcRenderer.invoke('pharma:products:deleteAtomic', id),
  adjustProductStock: (productId, delta) =>
    ipcRenderer.invoke('pharma:products:adjustStock', productId, delta),
  previewImportProducts: (rows) =>
    ipcRenderer.invoke('pharma:products:previewImport', rows),
  importProductsUpsert: (rows, options) =>
    ipcRenderer.invoke('pharma:products:importUpsert', rows, options),

  // Batches
  listBatches: () => ipcRenderer.invoke('pharma:batches:list'),
  saveBatches: (items) => ipcRenderer.invoke('pharma:batches:save', items),
  addBatch: (productId, batchData) =>
    ipcRenderer.invoke('pharma:batches:add', productId, batchData),
  adjustBatchQty: (batchId, delta) =>
    ipcRenderer.invoke('pharma:batches:adjustQty', batchId, delta),

  // Provider Mappings
  listProviderMappings: () => ipcRenderer.invoke('pharma:mappings:list'),
  saveProviderMappings: (items) => ipcRenderer.invoke('pharma:mappings:save', items),

  // Sales
  listSales: () => ipcRenderer.invoke('pharma:sales:list'),
  getRecentSales: (limit) => ipcRenderer.invoke('pharma:sales:recent', limit),
  completeSale: (payload) => ipcRenderer.invoke('pharma:sales:complete', payload),
  getTodaySalesSummary: (localDateStr) =>
    ipcRenderer.invoke('pharma:sales:todaySummary', localDateStr),
  getPeriodStatistics: (months) => ipcRenderer.invoke('pharma:stats:period', months),

  // Scan History
  listScanHistory: () => ipcRenderer.invoke('pharma:history:list'),
  saveScanHistory: (items) => ipcRenderer.invoke('pharma:history:save', items),
  recordScanHistory: (entry) => ipcRenderer.invoke('pharma:history:record', entry),

  // Settings & Demo Flag
  getSettings: () => ipcRenderer.invoke('pharma:settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('pharma:settings:save', settings),
  setDemoFlag: (isDemoData) => ipcRenderer.invoke('pharma:meta:setDemo', isDemoData),
  resetDemoData: () => ipcRenderer.invoke('pharma:meta:resetDemo'),
  clearAllData: () => ipcRenderer.invoke('pharma:meta:clearAll'),

  // Owner PIN Auth
  getOwnerAuthStatus: () => ipcRenderer.invoke('pharma:auth:status'),
  setOwnerPin: (payload) => ipcRenderer.invoke('pharma:auth:setPin', payload),
  unlockOwnerSession: (pin) => ipcRenderer.invoke('pharma:auth:unlock', pin),
  lockOwnerSession: () => ipcRenderer.invoke('pharma:auth:lock'),
  disableOwnerPin: (currentPin) => ipcRenderer.invoke('pharma:auth:disablePin', currentPin),
  setOwnerAutoLockMinutes: (minutes) => ipcRenderer.invoke('pharma:auth:setAutoLock', minutes),

  // Backups
  getBackupDir: () => ipcRenderer.invoke('pharma:backup:dir'),
  listBackups: () => ipcRenderer.invoke('pharma:backup:list'),
  openBackupDir: () => ipcRenderer.invoke('pharma:backup:openDir'),
  backupNow: () => ipcRenderer.invoke('pharma:backup:now'),
  restoreBackup: (explicitPath) => ipcRenderer.invoke('pharma:backup:restore', explicitPath),
  restoreJsonState: (snapshot) => ipcRenderer.invoke('pharma:backup:restoreJson', snapshot),

  // Database Maintenance
  getDatabaseStats: () => ipcRenderer.invoke('pharma:db:stats'),
  pruneOldRecords: (options) => ipcRenderer.invoke('pharma:db:prune', options || {}),

  // Clipboard
  copyToClipboard: (text) => ipcRenderer.invoke('pharma:clipboard:write', text),

  // LAN Host / Client Mode
  getLanConfig: () => ipcRenderer.invoke('pharma:lan:getConfig'),
  getLanStatus: () => ipcRenderer.invoke('pharma:lan:getStatus'),
  updateLanConfig: (patch) => ipcRenderer.invoke('pharma:lan:updateConfig', patch),
  regeneratePairingKey: () => ipcRenderer.invoke('pharma:lan:regenerateKey'),
  testLanConnection: (payload) => ipcRenderer.invoke('pharma:lan:testConnection', payload),
  reconnectLan: () => ipcRenderer.invoke('pharma:lan:reconnect'),
  onLanStateChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_e, payload) => callback(payload);
    ipcRenderer.on('pharma:lan:stateChanged', handler);
    return () => ipcRenderer.removeListener('pharma:lan:stateChanged', handler);
  },
  onLanStatusChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_e, payload) => callback(payload);
    ipcRenderer.on('pharma:lan:statusChanged', handler);
    return () => ipcRenderer.removeListener('pharma:lan:statusChanged', handler);
  },
});
