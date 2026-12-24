const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pharmaAPI', {
  // State
  getAllState: () => ipcRenderer.invoke('pharma:state:getAll'),

  // Products
  listProducts: () => ipcRenderer.invoke('pharma:products:list'),
  saveProducts: (items) => ipcRenderer.invoke('pharma:products:save', items),
  upsertProduct: (product) => ipcRenderer.invoke('pharma:products:upsert', product),
  deleteProduct: (id) => ipcRenderer.invoke('pharma:products:delete', id),
  importProductsUpsert: (rows, options) =>
    ipcRenderer.invoke('pharma:products:importUpsert', rows, options),

  // Batches
  listBatches: () => ipcRenderer.invoke('pharma:batches:list'),
  saveBatches: (items) => ipcRenderer.invoke('pharma:batches:save', items),

  // Provider Mappings
  listProviderMappings: () => ipcRenderer.invoke('pharma:mappings:list'),
  saveProviderMappings: (items) => ipcRenderer.invoke('pharma:mappings:save', items),

  // Sales
  listSales: () => ipcRenderer.invoke('pharma:sales:list'),
  getRecentSales: (limit) => ipcRenderer.invoke('pharma:sales:recent', limit),
  createSale: (sale, items) => ipcRenderer.invoke('pharma:sales:create', sale, items),
  completeSale: (payload) => ipcRenderer.invoke('pharma:sales:complete', payload),

  // Scan History
  listScanHistory: () => ipcRenderer.invoke('pharma:history:list'),
  saveScanHistory: (items) => ipcRenderer.invoke('pharma:history:save', items),

  // Settings & Demo Flag
  getSettings: () => ipcRenderer.invoke('pharma:settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('pharma:settings:save', settings),
  setDemoFlag: (isDemoData) => ipcRenderer.invoke('pharma:meta:setDemo', isDemoData),

  // Backups
  getBackupDir: () => ipcRenderer.invoke('pharma:backup:dir'),
  listBackups: () => ipcRenderer.invoke('pharma:backup:list'),
  openBackupDir: () => ipcRenderer.invoke('pharma:backup:openDir'),
  backupNow: () => ipcRenderer.invoke('pharma:backup:now'),
  restoreBackup: (explicitPath) => ipcRenderer.invoke('pharma:backup:restore', explicitPath),
});
