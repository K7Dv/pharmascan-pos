import { DEFAULT_SETTINGS } from '../i18n.js';

// ============================================================================
// MODULAR STORAGE ADAPTER (Electron IPC -> node:sqlite in main process)
// Products, batches, scan history, and demo flag use atomic IPC methods.
// Only settings and providerMappings persist via this ordered FIFO queue.
// ============================================================================

export function getPharmaApi() {
    if (typeof window === 'undefined' || !window.pharmaAPI) {
        throw new Error('Desktop database bridge (window.pharmaAPI) is unavailable.');
    }
    return window.pharmaAPI;
}

export const StorageAdapter = {
    _queue: Promise.resolve(),
    save(key, value, onError) {
        const run = async () => {
            const api = getPharmaApi();
            if (key === 'providerMappings') return await api.saveProviderMappings(value);
            if (key === 'settings') return await api.saveSettings(value);
            return null;
        };
        this._queue = this._queue.then(run, run).catch((err) => {
            console.error(`Failed to persist ${key}:`, err);
            if (onError) onError(err);
        });
        return this._queue;
    },
    async loadAll() {
        const data = await getPharmaApi().getAllState();
        return {
            products: Array.isArray(data.products) ? data.products : [],
            batches: Array.isArray(data.batches) ? data.batches : [],
            providerMappings: Array.isArray(data.providerMappings) ? data.providerMappings : [],
            scanHistory: Array.isArray(data.scanHistory) ? data.scanHistory : [],
            settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
            isDemoData: Boolean(data.isDemoData),
            ownerAuth: data.ownerAuth || null,
            stateRev: typeof data.stateRev === 'number' ? data.stateRev : 0,
        };
    },
};
