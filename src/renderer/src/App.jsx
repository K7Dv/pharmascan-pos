import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
    AlertTriangle,
    BarChart3,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Lock,
    Menu,
    Package,
    RefreshCw,
    ScanBarcode,
    Settings,
    Sparkles,
    Unlock,
    Upload,
    Volume2,
    VolumeX,
    Wifi,
    WifiOff,
} from 'lucide-react';
import { DEFAULT_SETTINGS, I18N } from './i18n.js';
import {
    isGroupSeparatorKeyEvent,
    parseScannedCode,
    translateAzertyKey,
} from './utils/scanner.js';
import { playAudioTone } from './utils/audio.js';
import {
    downloadFile,
    findInStockGenerics,
    formatPrice,
    getActiveProductBatches,
    getAvailableStock,
    getExpiryStatus,
    getFinalPrice,
    getLocalDateStamp,
    getSellableStock,
    hasCustomOverride,
    isProductAllExpired,
    isScannedBoxExpired,
    parseCsvRobust,
    reconcileBasketWithState,
} from './utils/helpers.js';
import { StorageAdapter, getPharmaApi } from './services/storage.js';
import {
    extractSpreadsheetCell,
    normalizeExcelDate,
    normalizeNumericValue,
    parseSpreadsheetBuffer,
} from './spreadsheetImport.js';
import CounterView from './components/CounterView.jsx';
import CounterBasket from './components/CounterBasket.jsx';
import InventoryView from './components/InventoryView.jsx';
import ImportView from './components/ImportView.jsx';
import ReportsView from './components/ReportsView.jsx';
import SettingsView from './components/SettingsView.jsx';
import {
    AddBatchModal,
    ConfirmDialog,
    EditProductModal,
    OwnerPinModal,
    QuickAddModal,
} from './components/Modals.jsx';

// Backward-compatible re-exports
export { parseScannedCode } from './utils/scanner.js';
export { getActiveProductBatches, getAvailableStock } from './utils/helpers.js';

const DEFAULT_OWNER_AUTH = {
    hasPin: false,
    unlocked: true,
    autoLockMinutes: 10,
    lockoutRemainingSec: 0,
};

export default function App() {
    const [products, setProducts] = useState([]);
    const [batches, setBatches] = useState([]);
    const [providerMappings, setProviderMappings] = useState([]);
    const [scanHistory, setScanHistory] = useState([]);
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [isHydrated, setIsHydrated] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [backupDir, setBackupDir] = useState('');
    const [backupBusy, setBackupBusy] = useState(false);
    const lastSavedRef = useRef({});
    const toastTimerRef = useRef(null);

    const [activeView, setActiveView] = useState('scan');
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [simDockOpen, setSimDockOpen] = useState(false);

    // Scan Counter state
    const [activeProductId, setActiveProductId] = useState(null);
    const [lastParsedScan, setLastParsedScan] = useState(null);
    const [manualQuery, setManualQuery] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);
    const [inputFocused, setInputFocused] = useState(false);
    const [inlineTagInput, setInlineTagInput] = useState('');
    const [showInlineTag, setShowInlineTag] = useState(false);
    const searchInputRef = useRef(null);

    // Modals
    const [quickAddModal, setQuickAddModal] = useState(null);
    const [editModalProduct, setEditModalProduct] = useState(null);
    const [addBatchModal, setAddBatchModal] = useState(null);
    const [confirmDialog, setConfirmDialog] = useState(null);
    const [toast, setToast] = useState(null);

    // Owner PIN Auth state
    const [ownerAuth, setOwnerAuth] = useState(DEFAULT_OWNER_AUTH);
    const [pinModalOpen, setPinModalOpen] = useState(false);
    const pendingOwnerActionRef = useRef(null);
    const isOwnerLocked = Boolean(ownerAuth.hasPin && !ownerAuth.unlocked);
    const isOwnerLockedRef = useRef(isOwnerLocked);
    isOwnerLockedRef.current = isOwnerLocked;

    // Reports & DB Maintenance state (Owner-locked, cleared on lock)
    const [reportMonths, setReportMonths] = useState(3);
    const [reportData, setReportData] = useState(null);
    const [dbStats, setDbStats] = useState(null);
    const [reportLoading, setReportLoading] = useState(false);
    const [pruneBusy, setPruneBusy] = useState(false);
    const reportsReqIdRef = useRef(0);

    // Inventory filters
    const [invSearch, setInvSearch] = useState('');
    const [invTagFilter, setInvTagFilter] = useState('');
    const [invStatusFilter, setInvStatusFilter] = useState('all');

    // Counter Basket & Change Calculator state
    const [basket, setBasket] = useState([]);
    const [basketOpen, setBasketOpen] = useState(true);
    const [cashGiven, setCashGiven] = useState('');
    const [saleBusy, setSaleBusy] = useState(false);

    // LAN Host / Client state
    const [lanConfig, setLanConfig] = useState(null);
    const [lanStatus, setLanStatus] = useState(null);
    const lastStateRevRef = useRef(0);
    const lanStatusSeqRef = useRef(0);
    const syncTimerRef = useRef(null);
    const syncInFlightRef = useRef(false);
    const syncPendingReasonRef = useRef(null);
    const isHydratedRef = useRef(false);
    isHydratedRef.current = isHydrated;
    const prevLanStateRef = useRef(null);
    const mountedRef = useRef(true);

    const autoAddToBasket = settings.autoAddToBasket !== false;
    const setAutoAddToBasket = useCallback((valOrUpdater) => {
        setSettings((s) => {
            const prev = s.autoAddToBasket !== false;
            const next =
                typeof valOrUpdater === 'function' ? Boolean(valOrUpdater(prev)) : Boolean(valOrUpdater);
            return prev === next ? s : { ...s, autoAddToBasket: next };
        });
    }, []);

    const isClientMode = lanStatus?.lanMode === 'client' || lanConfig?.lanMode === 'client';
    const isHostMode = lanStatus?.lanMode === 'host' || lanConfig?.lanMode === 'host';
    const isLanUnauthorized = isClientMode && lanStatus?.state === 'unauthorized';
    const isLanOffline = isClientMode && lanStatus?.state !== 'connected';
    const showClientAlertBanner =
        isClientMode && ['reconnecting', 'offline', 'unauthorized'].includes(lanStatus?.state);
    const showHostErrorBanner = isHostMode && lanStatus?.state === 'host_error';

    // Today's Cash Summary state
    const [todaySummary, setTodaySummary] = useState(() => ({
        date: getLocalDateStamp(),
        saleCount: 0,
        totalUnits: 0,
        totalRevenue: 0,
        sales: [],
    }));
    const [dailyLogOpen, setDailyLogOpen] = useState(false);

    // Import state
    const [csvRawName, setCsvRawName] = useState('');
    const [csvData, setCsvData] = useState(null);
    const [excelBuffer, setExcelBuffer] = useState(null);
    const [isDraggingImport, setIsDraggingImport] = useState(false);
    const [colMapping, setColMapping] = useState({
        code: '',
        name: '',
        price: '',
        purchasePrice: '',
        dci: '',
        brand: '',
        tags: '',
        lot: '',
        expiry: '',
        stock: '',
    });
    const [supplierProfileName, setSupplierProfileName] = useState('');
    const [selectedProfileId, setSelectedProfileId] = useState('');
    const [updateExistingNames, setUpdateExistingNames] = useState(false);
    const [addStockOnImport, setAddStockOnImport] = useState(false);
    const [importBusy, setImportBusy] = useState(false);
    const [dryRunSummary, setDryRunSummary] = useState(null);
    const previewReqIdRef = useRef(0);

    const t = I18N.fr;

    const formatApiErrorMessage = useCallback(
        (err, fallback) => {
            const code = String(err?.code || err?.errorCode || '').toUpperCase();
            const rawMsg = String(err?.message || '');
            if (code === 'LAN_UNAUTHORIZED' || /LAN_UNAUTHORIZED|Invalid pairing key/i.test(rawMsg)) {
                return t.errLanUnauthorized;
            }
            if (code === 'LAN_TIMEOUT' || /LAN_TIMEOUT|timed out/i.test(rawMsg)) {
                return t.errLanTimeout;
            }
            if (
                code === 'LAN_OFFLINE' ||
                /LAN_OFFLINE|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|LAN client is not connected/i.test(rawMsg)
            ) {
                return t.errLanOffline;
            }
            if (code === 'HOST_ONLY' || /HOST_ONLY/i.test(rawMsg)) {
                return t.errHostOnly;
            }
            return rawMsg || fallback;
        },
        [t.errLanUnauthorized, t.errLanTimeout, t.errLanOffline, t.errHostOnly]
    );

    const showToast = useCallback((msg, type = 'success') => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToast({ msg, type });
        toastTimerRef.current = setTimeout(() => {
            setToast(null);
            toastTimerRef.current = null;
        }, 3000);
    }, []);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
        };
    }, []);

    const applyDatabaseState = useCallback((data) => {
        if (!data) return;
        if (typeof data.stateRev === 'number' && data.stateRev > lastStateRevRef.current) {
            lastStateRevRef.current = data.stateRev;
        }
        const nextSettings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
        const nextProducts = Array.isArray(data.products) ? data.products : [];
        const nextBatches = Array.isArray(data.batches) ? data.batches : [];
        const nextMappings = Array.isArray(data.providerMappings) ? data.providerMappings : [];
        const nextHistory = Array.isArray(data.scanHistory) ? data.scanHistory : [];
        lastSavedRef.current = {
            providerMappings: nextMappings,
            settings: nextSettings,
        };
        setProducts(nextProducts);
        setBatches(nextBatches);
        setProviderMappings(nextMappings);
        setScanHistory(nextHistory);
        setSettings(nextSettings);
        if (data.ownerAuth && typeof data.ownerAuth === 'object') {
            setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...data.ownerAuth });
        }
    }, []);

    const refreshTodaySummary = useCallback(async () => {
        try {
            const summary = await getPharmaApi().getTodaySalesSummary(getLocalDateStamp());
            if (summary && typeof summary === 'object') {
                setTodaySummary(summary);
            }
        } catch {
            // Non-fatal
        }
    }, []);

    const refreshLanMetadata = useCallback(async () => {
        const seq = lanStatusSeqRef.current;
        try {
            const api = getPharmaApi();
            const [cfg, st] = await Promise.all([
                api.getLanConfig ? api.getLanConfig() : Promise.resolve(null),
                api.getLanStatus ? api.getLanStatus() : Promise.resolve(null),
            ]);
            if (!mountedRef.current) return;
            if (cfg && typeof cfg === 'object') setLanConfig(cfg);
            const nextStatus =
                st && typeof st === 'object'
                    ? st
                    : cfg?.status && typeof cfg.status === 'object'
                      ? cfg.status
                      : null;
            if (nextStatus && seq === lanStatusSeqRef.current) {
                setLanStatus(nextStatus);
                if (prevLanStateRef.current === null && typeof nextStatus.state === 'string') {
                    prevLanStateRef.current = nextStatus.state;
                }
            }
        } catch {
            // Ignore when unavailable (e.g. unit tests)
        }
    }, []);

    const runSilentSync = useCallback(
        async (reason = 'sync') => {
            if (syncInFlightRef.current) {
                syncPendingReasonRef.current =
                    syncPendingReasonRef.current === 'restore' || reason === 'restore'
                        ? 'restore'
                        : reason || syncPendingReasonRef.current || 'sync';
                return;
            }
            syncInFlightRef.current = true;
            try {
                const data = await getPharmaApi().getAllState();
                if (!mountedRef.current) return;
                applyDatabaseState(data);
                refreshTodaySummary();
                if (reason === 'restore') {
                    setActiveProductId(null);
                    setLastParsedScan(null);
                    setBasket([]);
                    setCashGiven('');
                }
            } catch (err) {
                console.error('Silent LAN sync failed:', err);
            } finally {
                syncInFlightRef.current = false;
                const nextReason = syncPendingReasonRef.current;
                syncPendingReasonRef.current = null;
                if (mountedRef.current && nextReason) {
                    runSilentSync(nextReason);
                }
            }
        },
        [applyDatabaseState, refreshTodaySummary]
    );

    const scheduleSilentSync = useCallback(
        (reason = 'sync') => {
            syncPendingReasonRef.current =
                syncPendingReasonRef.current === 'restore' || reason === 'restore'
                    ? 'restore'
                    : reason || syncPendingReasonRef.current || 'sync';
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
            syncTimerRef.current = setTimeout(() => {
                syncTimerRef.current = null;
                if (syncInFlightRef.current) return;
                const nextReason = syncPendingReasonRef.current || 'sync';
                syncPendingReasonRef.current = null;
                runSilentSync(nextReason);
            }, 150);
        },
        [runSilentSync]
    );

    const hydrateFromDatabase = useCallback(
        async (isCancelled = () => false) => {
            setLoadError(null);
            await refreshLanMetadata();
            if (isCancelled()) return;
            try {
                const data = await StorageAdapter.loadAll();
                if (isCancelled()) return;
                applyDatabaseState(data);
                setIsHydrated(true);
                refreshTodaySummary();
                try {
                    const dir = await getPharmaApi().getBackupDir();
                    if (!isCancelled() && dir) setBackupDir(dir);
                } catch {
                    // Non-fatal
                }
            } catch (err) {
                if (isCancelled()) return;
                setLoadError(formatApiErrorMessage(err, t.errOpenDb));
            }
        },
        [applyDatabaseState, formatApiErrorMessage, refreshLanMetadata, refreshTodaySummary, t.errOpenDb]
    );

    // Subscribe once to real-time LAN status & state change events from main process
    useEffect(() => {
        let api = null;
        try {
            api = getPharmaApi();
        } catch {
            return;
        }
        const unsubStatus = api.onLanStatusChanged?.((nextStatus) => {
            if (!nextStatus || typeof nextStatus !== 'object') return;
            lanStatusSeqRef.current += 1;
            const prevState = prevLanStateRef.current;
            prevLanStateRef.current = nextStatus.state ?? null;
            setLanStatus(nextStatus);
            if (
                nextStatus.lanMode === 'client' &&
                prevState !== null &&
                prevState !== 'connected' &&
                nextStatus.state === 'connected'
            ) {
                if (!isHydratedRef.current) {
                    hydrateFromDatabase();
                } else {
                    scheduleSilentSync('reconnect');
                }
            }
        });
        const unsubState = api.onLanStateChanged?.((ev) => {
            if (
                ev?.type === 'ready' ||
                ev?.reason === 'restore' ||
                typeof ev?.rev !== 'number' ||
                ev.rev > lastStateRevRef.current
            ) {
                scheduleSilentSync(ev?.reason || ev?.type || 'sync');
            }
        });
        return () => {
            if (typeof unsubStatus === 'function') unsubStatus();
            if (typeof unsubState === 'function') unsubState();
        };
    }, [hydrateFromDatabase, scheduleSilentSync]);

    // Keep pairing key visibility in sync with Owner PIN lock/unlock state
    useEffect(() => {
        if (!isHydrated) return;
        refreshLanMetadata();
    }, [isHydrated, ownerAuth.unlocked, refreshLanMetadata]);

    // Refresh live LAN IPs and metadata whenever opening Settings
    useEffect(() => {
        if (isHydrated && activeView === 'settings') {
            refreshLanMetadata();
        }
    }, [isHydrated, activeView, refreshLanMetadata]);

    // Reset counter focus/dropdown flags when switching views
    useEffect(() => {
        setInputFocused(false);
        setShowDropdown(false);
        setShowInlineTag(false);
    }, [activeView]);

    // Refresh Today's Summary when returning to Scan Counter after midnight rollover
    useEffect(() => {
        if (!isHydrated || activeView !== 'scan') return;
        if (todaySummary.date !== getLocalDateStamp()) {
            refreshTodaySummary();
        }
    }, [isHydrated, activeView, todaySummary.date, refreshTodaySummary]);

    useEffect(() => {
        let cancelled = false;
        hydrateFromDatabase(() => cancelled);
        return () => {
            cancelled = true;
        };
    }, [hydrateFromDatabase]);

    const closePinModal = useCallback(() => {
        pendingOwnerActionRef.current = null;
        setPinModalOpen(false);
    }, []);

    const handleOwnerLockedResponse = useCallback(
        (res) => {
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
            showToast(t.ownerLockedToast, 'error');
            setPinModalOpen(true);
        },
        [showToast, t.ownerLockedToast]
    );

    const handleSaveError = useCallback(
        async (err) => {
            const isLocked =
                err?.code === 'OWNER_LOCKED' ||
                /OWNER_LOCKED|Owner PIN required/i.test(String(err?.message || ''));
            if (isLocked) {
                let freshAuth = null;
                try {
                    freshAuth = await getPharmaApi().getOwnerAuthStatus();
                } catch {
                    // Best effort
                }
                handleOwnerLockedResponse(freshAuth ? { ownerAuth: freshAuth } : undefined);
                return;
            }
            showToast(formatApiErrorMessage(err, t.errSaveDb), 'error');
        },
        [formatApiErrorMessage, handleOwnerLockedResponse, showToast, t.errSaveDb]
    );

    const requireOwner = useCallback(
        (actionFn) => {
            if (!isOwnerLocked) {
                actionFn();
                return;
            }
            pendingOwnerActionRef.current = actionFn;
            setPinModalOpen(true);
        },
        [isOwnerLocked]
    );

    const handleUnlockSubmit = useCallback(
        async (pin) => {
            const res = await getPharmaApi().unlockOwnerSession(pin);
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
            if (res?.ok) {
                setPinModalOpen(false);
                showToast(t.ownerUnlockedToast);
                const next = pendingOwnerActionRef.current;
                pendingOwnerActionRef.current = null;
                if (next) next();
            }
            return res;
        },
        [showToast, t.ownerUnlockedToast]
    );

    const handleLockNow = useCallback(async () => {
        try {
            const res = await getPharmaApi().lockOwnerSession();
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
            showToast(t.ownerLockedNowToast, 'info');
        } catch (err) {
            console.error('Lock failed:', err);
        }
    }, [showToast, t.ownerLockedNowToast]);

    const handleSetOwnerPin = useCallback(
        async (payload) => {
            const res = await getPharmaApi().setOwnerPin(payload);
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
            if (res?.ok) {
                showToast(t.pinSavedToast);
            }
            return res;
        },
        [showToast, t.pinSavedToast]
    );

    const handleDisableOwnerPin = useCallback(
        async (currentPin) => {
            const res = await getPharmaApi().disableOwnerPin(currentPin);
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
            if (res?.ok) {
                showToast(t.pinRemovedToast, 'info');
            }
            return res;
        },
        [showToast, t.pinRemovedToast]
    );

    const handleSetAutoLockMinutes = useCallback(
        async (minutes) => {
            const res = await getPharmaApi().setOwnerAutoLockMinutes(minutes);
            if (res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                return;
            }
            if (res?.ownerAuth) {
                setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...res.ownerAuth });
            }
        },
        [handleOwnerLockedResponse]
    );

    // Periodically sync auto-lock state from main process while unlocked with a PIN set
    useEffect(() => {
        if (!isHydrated || !ownerAuth.hasPin || !ownerAuth.unlocked) return;
        const syncAuth = async () => {
            try {
                const status = await getPharmaApi().getOwnerAuthStatus();
                if (status && typeof status === 'object') {
                    setOwnerAuth({ ...DEFAULT_OWNER_AUTH, ...status });
                }
            } catch {
                // Non-fatal
            }
        };
        const timer = setInterval(syncAuth, 15_000);
        window.addEventListener('focus', syncAuth);
        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', syncAuth);
        };
    }, [isHydrated, ownerAuth.hasPin, ownerAuth.unlocked]);

    // Persist ONLY settings & providerMappings via ordered FIFO queue.
    // Products, batches, scanHistory, and demo flag use atomic IPC calls.
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.providerMappings === providerMappings) return;
        lastSavedRef.current.providerMappings = providerMappings;
        StorageAdapter.save('providerMappings', providerMappings, handleSaveError);
    }, [isHydrated, providerMappings, handleSaveError]);
    useEffect(() => {
        if (!isHydrated || lastSavedRef.current.settings === settings) return;
        lastSavedRef.current.settings = settings;
        StorageAdapter.save('settings', settings, handleSaveError).then(async (res) => {
            if (res?.ok === false && res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                try {
                    const freshSettings = await getPharmaApi().getSettings();
                    if (freshSettings) {
                        const merged = { ...DEFAULT_SETTINGS, ...freshSettings };
                        lastSavedRef.current.settings = merged;
                        setSettings(merged);
                    }
                } catch {
                    // Ignore revert read failure
                }
            }
        });
    }, [isHydrated, settings, handleSaveError, handleOwnerLockedResponse]);

    useEffect(() => {
        document.documentElement.dir = 'ltr';
        document.documentElement.lang = 'fr';
    }, []);

    const findProductByParsed = useCallback(
        (parsed) => {
            const candidates = [parsed.lookupCode, parsed.gtin, ...(parsed.altCodes || [])]
                .filter(Boolean)
                .map((c) => c.toLowerCase());
            return products.find((p) => {
                const pCodes = [p.code, ...(p.altCodes || [])]
                    .filter(Boolean)
                    .map((c) => c.toLowerCase());
                return candidates.some((c) => pCodes.includes(c));
            });
        },
        [products]
    );

    const addToBasket = useCallback(
        (product, options = {}) => {
            if (!product) return false;
            const liveProduct = products.find((p) => p.id === product.id) || product;
            const blockedExpired =
                Boolean(options.scannedExpired) || isProductAllExpired(liveProduct.id, batches);
            if (blockedExpired) {
                playAudioTone('expired', settings.audioEnabled);
                showToast(t.expiredBlockedToast, 'error');
                return false;
            }
            const available = getSellableStock(liveProduct, batches);
            if (available <= 0) {
                playAudioTone('warn', settings.audioEnabled);
                showToast(t.outOfStockCannotSell, 'error');
                return false;
            }
            const existing = basket.find((it) => it.productId === liveProduct.id);
            const currentQty = existing ? Number(existing.qty || 0) : 0;
            if (currentQty >= available) {
                playAudioTone('warn', settings.audioEnabled);
                showToast(t.stockLimitReached.replace('{count}', String(available)), 'error');
                return false;
            }
            const unitPrice = getFinalPrice(liveProduct);
            setBasket((prev) => {
                const idx = prev.findIndex((it) => it.productId === liveProduct.id);
                if (idx >= 0) {
                    return prev.map((it, i) => (i === idx ? { ...it, unitPrice, qty: it.qty + 1 } : it));
                }
                return [
                    ...prev,
                    {
                        productId: liveProduct.id,
                        code: liveProduct.code,
                        name: liveProduct.name,
                        unitPrice,
                        qty: 1,
                    },
                ];
            });
            return true;
        },
        [
            products,
            batches,
            basket,
            settings.audioEnabled,
            showToast,
            t.expiredBlockedToast,
            t.outOfStockCannotSell,
            t.stockLimitReached,
        ]
    );

    const updateBasketQty = useCallback(
        (productId, delta) => {
            if (delta > 0) {
                if (isProductAllExpired(productId, batches)) {
                    playAudioTone('expired', settings.audioEnabled);
                    showToast(t.expiredBlockedToast, 'error');
                    return;
                }
                const liveProduct = products.find((p) => p.id === productId);
                const available = getSellableStock(liveProduct, batches);
                const current = basket.find((it) => it.productId === productId);
                const currentQty = current ? Number(current.qty || 0) : 0;
                if (available <= 0) {
                    playAudioTone('warn', settings.audioEnabled);
                    showToast(t.outOfStockCannotSell, 'error');
                    return;
                }
                if (currentQty >= available) {
                    playAudioTone('warn', settings.audioEnabled);
                    showToast(t.stockLimitReached.replace('{count}', String(available)), 'error');
                    return;
                }
            }
            setBasket((prev) =>
                prev
                    .map((it) => (it.productId === productId ? { ...it, qty: it.qty + delta } : it))
                    .filter((it) => it.qty > 0)
            );
        },
        [
            products,
            batches,
            basket,
            settings.audioEnabled,
            showToast,
            t.expiredBlockedToast,
            t.outOfStockCannotSell,
            t.stockLimitReached,
        ]
    );

    // Live Counter Basket synchronization whenever inventory or batches change
    useEffect(() => {
        if (saleBusy || basket.length === 0) return;
        const result = reconcileBasketWithState(basket, products, batches);
        if (!result.changed) return;
        setBasket(result.nextBasket);
        if (result.nextBasket.length === 0) {
            setCashGiven('');
        }
        const isWarning = result.removedNames.length > 0 || result.adjustedNames.length > 0;
        showToast(t.basketUpdatedToast, isWarning ? 'error' : 'info');
    }, [products, batches, basket, saleBusy, showToast, t.basketUpdatedToast]);

    const removeBasketItem = useCallback((productId) => {
        setBasket((prev) => prev.filter((it) => it.productId !== productId));
    }, []);

    const clearBasket = useCallback(() => {
        setBasket([]);
        setCashGiven('');
    }, []);

    const basketTotal = useMemo(
        () => basket.reduce((sum, it) => sum + Number(it.unitPrice || 0) * Number(it.qty || 0), 0),
        [basket]
    );
    const basketUnitCount = useMemo(
        () => basket.reduce((sum, it) => sum + Number(it.qty || 0), 0),
        [basket]
    );
    const cashGivenNum = cashGiven === '' ? 0 : Math.max(0, Number(cashGiven) || 0);
    const cashInsufficient =
        cashGiven !== '' && (!Number.isFinite(Number(cashGiven)) || Number(cashGiven) < basketTotal);
    const hasCashEntered = cashGiven !== '' && cashGivenNum > 0;
    const changeDue = cashGivenNum >= basketTotal && basketTotal > 0 ? cashGivenNum - basketTotal : 0;
    const remainingDue = hasCashEntered && cashGivenNum < basketTotal ? basketTotal - cashGivenNum : 0;

    const handleConfirmSale = async () => {
        if (basket.length === 0 || saleBusy || cashInsufficient) return;
        setSaleBusy(true);
        try {
            const payload = {
                items: basket.map((it) => ({
                    productId: it.productId,
                    code: it.code,
                    name: it.name,
                    unitPrice: Number(it.unitPrice || 0),
                    qty: Number(it.qty || 0),
                })),
                totalAmount: basketTotal,
                cashGiven: cashGiven === '' ? null : cashGivenNum,
                changeDue: cashGiven === '' ? null : Math.max(0, cashGivenNum - basketTotal),
            };
            const res = await getPharmaApi().completeSale(payload);
            if (!res || !res.ok) {
                if (res?.state) applyDatabaseState(res.state);
                const code = res?.errorCode;
                let msg = res?.message || t.errCompleteSale;
                if (code === 'OUT_OF_STOCK') msg = t.outOfStockCannotSell;
                else if (code === 'ALL_BATCHES_EXPIRED') msg = t.expiredBlockedToast;
                else if (code === 'INSUFFICIENT_STOCK') {
                    msg = t.errInsufficientStock.replace('{count}', String(res?.details?.available ?? 0));
                } else if (code === 'INSUFFICIENT_CASH') msg = t.errInsufficientCash;
                else if (code === 'INVALID_QTY') msg = t.errInvalidQty;
                else if (code === 'PRODUCT_NOT_FOUND') msg = t.errProductNotFound;
                playAudioTone('warn', settings.audioEnabled);
                showToast(msg, 'error');
                return;
            }
            if (res.state) applyDatabaseState(res.state);
            setBasket([]);
            setCashGiven('');
            refreshTodaySummary();
            playAudioTone('ok', settings.audioEnabled);
            showToast(`${t.saleConfirmed} — ${formatPrice(res.sale?.total ?? basketTotal, settings.currency)}`);
            document.activeElement?.blur?.();
            setInputFocused(false);
        } catch (err) {
            console.error('Complete sale failed:', err);
            showToast(formatApiErrorMessage(err, t.errCompleteSale), 'error');
        } finally {
            setSaleBusy(false);
        }
    };

    const handleScan = useCallback(
        (rawString) => {
            const parsed = parseScannedCode(rawString);
            if (!parsed.lookupCode) return;
            setLastParsedScan(parsed);

            const found = findProductByParsed(parsed);
            if (found) {
                setActiveProductId(found.id);
                setActiveView('scan');
                setManualQuery('');
                setShowDropdown(false);
                const prodBatches = getActiveProductBatches(found.id, batches);
                const expiryToCheck = parsed.expiry || (prodBatches[0] && prodBatches[0].expiry) || '';
                const expInfo = getExpiryStatus(expiryToCheck, settings.nearExpiryDays);
                const scannedExpired = isScannedBoxExpired(parsed);
                const allExpired = isProductAllExpired(found.id, batches);

                if (scannedExpired || allExpired) {
                    playAudioTone('expired', settings.audioEnabled);
                    showToast(t.expiredBlockedToast, 'error');
                } else if (autoAddToBasket) {
                    const added = addToBasket(found);
                    if (added) {
                        playAudioTone(expInfo.status === 'near' ? 'warn' : 'ok', settings.audioEnabled);
                    }
                } else {
                    playAudioTone(expInfo.status === 'near' ? 'warn' : 'ok', settings.audioEnabled);
                }

                const entry = {
                    id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    productId: found.id,
                    name: found.name,
                    code: parsed.lookupCode,
                    format: parsed.format,
                    price: getFinalPrice(found),
                    timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                };
                getPharmaApi()
                    .recordScanHistory(entry)
                    .then((res) => {
                        if (Array.isArray(res?.scanHistory)) {
                            setScanHistory(res.scanHistory);
                        }
                        if (typeof res?.state?.stateRev === 'number' && res.state.stateRev > lastStateRevRef.current) {
                            lastStateRevRef.current = res.state.stateRev;
                        }
                    })
                    .catch((err) => {
                        console.error('Failed to record scan history:', err);
                    });
            } else {
                playAudioTone('unknown', settings.audioEnabled);
                if (isOwnerLocked) {
                    showToast(t.ownerLockedToast, 'error');
                    requireOwner(() => setQuickAddModal({ parsed }));
                } else {
                    setQuickAddModal({ parsed });
                }
            }
        },
        [
            findProductByParsed,
            batches,
            settings.nearExpiryDays,
            settings.audioEnabled,
            autoAddToBasket,
            addToBasket,
            isOwnerLocked,
            requireOwner,
            showToast,
            t.expiredBlockedToast,
            t.ownerLockedToast,
        ]
    );

    // Global HID Scanner Listener + Keyboard Shortcuts
    const scanBufferRef = useRef('');
    const lastKeyTimeRef = useRef(0);
    const anyModalOpen = Boolean(
        quickAddModal || editModalProduct || addBatchModal || confirmDialog || pinModalOpen
    );
    const scannerActive = activeView === 'scan' && !inputFocused && !anyModalOpen && !showInlineTag;

    useEffect(() => {
        const onKeyDown = (e) => {
            const activeTag = document.activeElement?.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
                return;
            }
            if (activeView === 'scan' && !anyModalOpen && !inputFocused && !showInlineTag) {
                if (e.key === '/') {
                    e.preventDefault();
                    searchInputRef.current?.focus();
                    return;
                }
                if (e.key === 'Escape') {
                    setActiveProductId(null);
                    setLastParsedScan(null);
                    scanBufferRef.current = '';
                    return;
                }
                if ((e.key === 'e' || e.key === 'E') && activeProductId && scanBufferRef.current.length === 0) {
                    const prod = products.find((p) => p.id === activeProductId);
                    if (prod) {
                        e.preventDefault();
                        requireOwner(() => setEditModalProduct(prod));
                        return;
                    }
                }
            }

            if (!scannerActive) return;

            const now = Date.now();
            const maxDelay = Number(settings.maxDelayMs) || 60;
            if (now - lastKeyTimeRef.current > maxDelay) scanBufferRef.current = '';
            lastKeyTimeRef.current = now;

            if (isGroupSeparatorKeyEvent(e)) {
                e.preventDefault();
                scanBufferRef.current += '\x1D';
                return;
            }

            if (e.key === 'Enter' || (e.key === 'Tab' && scanBufferRef.current.length >= 4)) {
                if (scanBufferRef.current.length >= 3) {
                    e.preventDefault();
                    const code = scanBufferRef.current;
                    scanBufferRef.current = '';
                    handleScan(code);
                }
                return;
            }

            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                if (e.key === ' ' && scanBufferRef.current.length > 0) {
                    e.preventDefault();
                }
                scanBufferRef.current += settings.azertyFix ? translateAzertyKey(e.key) : e.key;
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        scannerActive,
        activeView,
        anyModalOpen,
        inputFocused,
        showInlineTag,
        activeProductId,
        products,
        settings.maxDelayMs,
        settings.azertyFix,
        handleScan,
        requireOwner,
    ]);

    const activeProduct = useMemo(
        () => products.find((p) => p.id === activeProductId) || null,
        [products, activeProductId]
    );
    const activeBatches = useMemo(
        () => (activeProduct ? getActiveProductBatches(activeProduct.id, batches) : []),
        [batches, activeProduct]
    );
    const activeAvailableStock = useMemo(
        () => (activeProduct ? getAvailableStock(activeProduct, batches) : 0),
        [activeProduct, batches]
    );
    const inStockGenerics = useMemo(
        () =>
            activeProduct
                ? findInStockGenerics(activeProduct, products, batches)
                      .slice(0, 5)
                      .map((p) => ({ product: p, available: getSellableStock(p, batches) }))
                : [],
        [activeProduct, products, batches]
    );

    const allTags = useMemo(() => {
        const s = new Set();
        products.forEach((p) => (p.tags || []).forEach((tag) => s.add(tag)));
        return Array.from(s).sort();
    }, [products]);

    const stats = useMemo(() => {
        let customPriced = 0;
        let expiringSoon = 0;
        let expiredCount = 0;
        let lowStock = 0;
        products.forEach((p) => {
            if (hasCustomOverride(p)) customPriced++;
            const avail = getAvailableStock(p, batches);
            if (avail <= 5) lowStock++;
            const activeB = getActiveProductBatches(p.id, batches);
            const earliest = activeB.map((b) => b.expiry).filter(Boolean)[0];
            if (earliest) {
                const st = getExpiryStatus(earliest, settings.nearExpiryDays).status;
                if (st === 'expired') expiredCount++;
                else if (st === 'near') expiringSoon++;
            }
        });
        return { total: products.length, customPriced, expiringSoon, expiredCount, lowStock };
    }, [products, batches, settings.nearExpiryDays]);

    const manualMatches = useMemo(() => {
        const q = manualQuery.trim().toLowerCase();
        if (!q) return [];
        return products
            .filter(
                (p) =>
                    p.name.toLowerCase().includes(q) ||
                    p.code.toLowerCase().includes(q) ||
                    (p.dci || '').toLowerCase().includes(q) ||
                    (p.brand || '').toLowerCase().includes(q) ||
                    (p.tags || []).some((tag) => tag.toLowerCase().includes(q))
            )
            .slice(0, 6);
    }, [manualQuery, products]);

    // Atomic Stock, Batch, Tag & Product mutations (Owner PIN enforced)
    const adjustBatchQty = (batchId, delta) => {
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().adjustBatchQty(batchId, delta);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (!res?.ok) {
                    if (res?.state) applyDatabaseState(res.state);
                    showToast(res?.message || t.errUpdateBatchQty, 'error');
                    return;
                }
                if (res.state) applyDatabaseState(res.state);
            } catch (err) {
                console.error('Failed to adjust batch qty:', err);
                showToast(formatApiErrorMessage(err, t.errUpdateBatchQty), 'error');
            }
        });
    };

    const adjustProductStock = (productId, delta) => {
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().adjustProductStock(productId, delta);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (!res?.ok) {
                    if (res?.state) applyDatabaseState(res.state);
                    showToast(res?.message || t.errUpdateStock, 'error');
                    return;
                }
                if (res.state) applyDatabaseState(res.state);
            } catch (err) {
                console.error('Failed to adjust product stock:', err);
                showToast(formatApiErrorMessage(err, t.errUpdateStock), 'error');
            }
        });
    };

    const addInlineTag = (productId, newTag) => {
        const clean = newTag.trim();
        setInlineTagInput('');
        setShowInlineTag(false);
        if (!clean) return;
        const prod = products.find((p) => p.id === productId);
        if (!prod) return;
        if ((prod.tags || []).some((x) => x.toLowerCase() === clean.toLowerCase())) return;
        const { batches: _omit, ...productPayload } = {
            ...prod,
            tags: [...(prod.tags || []), clean],
            updatedAt: new Date().toISOString(),
        };
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().saveProductAtomic(productPayload);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (!res?.ok) {
                    if (res?.state) applyDatabaseState(res.state);
                    showToast(res?.message || t.errAddTag, 'error');
                    return;
                }
                if (res.state) applyDatabaseState(res.state);
            } catch (err) {
                console.error('Failed to add tag:', err);
                showToast(formatApiErrorMessage(err, t.errAddTag), 'error');
            }
        });
    };

    const removeInlineTag = (productId, tagToRemove) => {
        const prod = products.find((p) => p.id === productId);
        if (!prod) return;
        const { batches: _omit, ...productPayload } = {
            ...prod,
            tags: (prod.tags || []).filter((x) => x !== tagToRemove),
            updatedAt: new Date().toISOString(),
        };
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().saveProductAtomic(productPayload);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (!res?.ok) {
                    if (res?.state) applyDatabaseState(res.state);
                    showToast(res?.message || t.errRemoveTag, 'error');
                    return;
                }
                if (res.state) applyDatabaseState(res.state);
            } catch (err) {
                console.error('Failed to remove tag:', err);
                showToast(formatApiErrorMessage(err, t.errRemoveTag), 'error');
            }
        });
    };

    const saveQuickAdd = async (formData, modalBatches = []) => {
        const newId = `p-${Date.now()}`;
        const parsed = quickAddModal?.parsed || { format: 'Manual', altCodes: [], serial: '' };
        const cleanCode = formData.code.trim();
        const validBatches = (Array.isArray(modalBatches) ? modalBatches : [])
            .map((b) => ({
                id: b.id || `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                productId: newId,
                lot: String(b.lot || '').trim(),
                expiry: String(b.expiry || '').trim(),
                serial: String(b.serial || parsed.serial || '').trim(),
                qty: Math.floor(Number(b.qty) || 0),
            }))
            .filter((b) => b.qty > 0);
        const computedStock =
            validBatches.length > 0
                ? validBatches.reduce((sum, b) => sum + b.qty, 0)
                : Math.max(0, Math.floor(Number(formData.stock) || 0));
        const newProduct = {
            id: newId,
            code: cleanCode,
            altCodes:
                cleanCode.length === 14 && cleanCode.startsWith('0')
                    ? [cleanCode.slice(1)]
                    : parsed.altCodes || [],
            format: parsed.format || 'Manual',
            name: formData.name.trim(),
            dci: (formData.dci || '').trim(),
            brand: formData.brand.trim(),
            tags: formData.tags
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            purchasePrice:
                formData.purchasePrice === '' || formData.purchasePrice === undefined || formData.purchasePrice === null
                    ? null
                    : Number(formData.purchasePrice),
            providerPrice: Number(formData.price) || 0,
            customPrice: null,
            stock: computedStock,
            source: 'manual',
            notes: formData.notes.trim(),
            updatedAt: new Date().toISOString(),
        };
        try {
            const res = await getPharmaApi().saveProductAtomic(
                { ...newProduct, batches: validBatches },
                { clearDemoFlag: true }
            );
            if (res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                return;
            }
            if (!res?.ok) {
                if (res?.state) applyDatabaseState(res.state);
                if (res?.errorCode === 'DUPLICATE_CODE') {
                    showToast(
                        t.errDuplicateCode.replace('{name}', res?.existingProduct?.name || formData.code),
                        'error'
                    );
                    return;
                }
                showToast(res?.message || t.errSaveProduct, 'error');
                return;
            }
            if (res.state) applyDatabaseState(res.state);
            setQuickAddModal(null);
            setActiveProductId(res.product?.id || newId);
            setActiveView('scan');
            playAudioTone('ok', settings.audioEnabled);
            showToast(t.toastProductAdded.replace('{name}', newProduct.name));
        } catch (err) {
            console.error('Quick-add save failed:', err);
            showToast(formatApiErrorMessage(err, t.errSaveProduct), 'error');
        }
    };

    const saveEditedProduct = async (updated, updatedBatches) => {
        const validBatches = (Array.isArray(updatedBatches) ? updatedBatches : [])
            .map((b) => ({
                ...b,
                productId: updated.id,
                lot: String(b.lot || '').trim(),
                expiry: String(b.expiry || '').trim(),
                serial: String(b.serial || '').trim(),
                qty: Math.floor(Number(b.qty) || 0),
            }))
            .filter((b) => b.qty > 0);
        const computedStock =
            validBatches.length > 0
                ? validBatches.reduce((sum, b) => sum + b.qty, 0)
                : Math.max(0, Math.floor(Number(updated.stock) || 0));
        try {
            const res = await getPharmaApi().saveProductAtomic({
                ...updated,
                dci: (updated.dci || '').trim(),
                stock: computedStock,
                updatedAt: new Date().toISOString(),
                batches: validBatches,
            });
            if (res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                return;
            }
            if (!res?.ok) {
                if (res?.state) applyDatabaseState(res.state);
                showToast(res?.message || t.errUpdateProduct, 'error');
                return;
            }
            if (res.state) applyDatabaseState(res.state);
            setEditModalProduct(null);
            showToast(t.toastProductUpdated.replace('{name}', updated.name));
        } catch (err) {
            console.error('Edit product save failed:', err);
            showToast(formatApiErrorMessage(err, t.errUpdateProduct), 'error');
        }
    };

    const saveSingleBatch = async (product, batchData) => {
        const qty = Math.floor(Number(batchData.qty) || 0);
        if (qty <= 0) {
            showToast(t.errInvalidQty, 'error');
            return;
        }
        try {
            const res = await getPharmaApi().addBatch(product.id, {
                lot: String(batchData.lot || '').trim(),
                expiry: String(batchData.expiry || '').trim(),
                serial: String(batchData.serial || '').trim(),
                qty,
                unitCost:
                    batchData.unitCost === '' || batchData.unitCost === undefined || batchData.unitCost === null
                        ? null
                        : Number(batchData.unitCost),
            });
            if (res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                return;
            }
            if (!res?.ok) {
                if (res?.state) applyDatabaseState(res.state);
                showToast(res?.message || t.errAddBatch, 'error');
                return;
            }
            if (res.state) applyDatabaseState(res.state);
            setAddBatchModal(null);
            showToast(t.toastBatchAdded.replace('{name}', product.name));
        } catch (err) {
            console.error('Add batch failed:', err);
            showToast(formatApiErrorMessage(err, t.errAddBatch), 'error');
        }
    };

    const deleteProduct = (prod) => {
        requireOwner(() => {
            setConfirmDialog({
                title: t.confirmDelete,
                message: t.confirmDeleteMsg.replace('{name}', prod.name).replace('{code}', prod.code),
                danger: true,
                onConfirm: async () => {
                    setConfirmDialog(null);
                    try {
                        const res = await getPharmaApi().deleteProductAtomic(prod.id);
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (!res?.ok) {
                            if (res?.state) applyDatabaseState(res.state);
                            showToast(res?.message || t.errDeleteProduct, 'error');
                            return;
                        }
                        if (res.state) applyDatabaseState(res.state);
                        if (activeProductId === prod.id) {
                            setActiveProductId(null);
                            setLastParsedScan(null);
                        }
                        showToast(t.toastProductDeleted.replace('{name}', prod.name), 'info');
                    } catch (err) {
                        console.error('Delete product failed:', err);
                        showToast(formatApiErrorMessage(err, t.errDeleteProduct), 'error');
                    }
                },
            });
        });
    };

    // Clear selected supplier profile if it no longer exists in providerMappings
    useEffect(() => {
        if (selectedProfileId && !providerMappings.some((m) => m.id === selectedProfileId)) {
            setSelectedProfileId('');
        }
    }, [providerMappings, selectedProfileId]);

    const handleJumpToInventoryFilter = useCallback((statusFilter = 'all') => {
        setInvStatusFilter(statusFilter);
        setInvSearch('');
        setInvTagFilter('');
        setActiveView('inventory');
    }, []);

    const handleSaveProviderProfile = useCallback(
        (name, mapping) => {
            const cleanName = String(name || '').trim();
            if (!cleanName) return;
            requireOwner(async () => {
                const newProfile = {
                    id: `pm-${Date.now()}`,
                    name: cleanName,
                    mapping: { ...(mapping || {}) },
                };
                const nextMappings = [newProfile, ...providerMappings];
                let saveError = null;
                await StorageAdapter.save('providerMappings', nextMappings, (err) => {
                    saveError = err;
                });
                if (saveError) {
                    const isLocked =
                        saveError?.code === 'OWNER_LOCKED' ||
                        /OWNER_LOCKED|Owner PIN required/i.test(String(saveError?.message || ''));
                    if (isLocked) {
                        let freshAuth = null;
                        try {
                            freshAuth = await getPharmaApi().getOwnerAuthStatus();
                        } catch {
                            // Best effort
                        }
                        handleOwnerLockedResponse(freshAuth ? { ownerAuth: freshAuth } : undefined);
                        return;
                    }
                    showToast(formatApiErrorMessage(saveError, t.errSaveProfile), 'error');
                    return;
                }
                lastSavedRef.current.providerMappings = nextMappings;
                setProviderMappings(nextMappings);
                setSelectedProfileId(newProfile.id);
                setSupplierProfileName('');
                showToast(t.toastProfileSaved);
            });
        },
        [formatApiErrorMessage, providerMappings, requireOwner, handleOwnerLockedResponse, showToast, t.errSaveProfile, t.toastProfileSaved]
    );

    const handleDeleteProviderProfile = useCallback(
        (profileId) => {
            if (!profileId) return;
            requireOwner(() => {
                const profile = providerMappings.find((m) => m.id === profileId);
                if (!profile) return;
                setConfirmDialog({
                    title: t.deleteProfileConfirmTitle,
                    message: t.deleteProfileConfirmMsg.replace('{name}', profile.name),
                    danger: true,
                    onConfirm: async () => {
                        setConfirmDialog(null);
                        const nextMappings = providerMappings.filter((m) => m.id !== profileId);
                        let saveError = null;
                        await StorageAdapter.save('providerMappings', nextMappings, (err) => {
                            saveError = err;
                        });
                        if (saveError) {
                            const isLocked =
                                saveError?.code === 'OWNER_LOCKED' ||
                                /OWNER_LOCKED|Owner PIN required/i.test(String(saveError?.message || ''));
                            if (isLocked) {
                                let freshAuth = null;
                                try {
                                    freshAuth = await getPharmaApi().getOwnerAuthStatus();
                                } catch {
                                    // Fallback to opening modal even if status read fails
                                }
                                handleOwnerLockedResponse(freshAuth ? { ownerAuth: freshAuth } : undefined);
                                return;
                            }
                            showToast(formatApiErrorMessage(saveError, t.errDeleteProfile), 'error');
                            return;
                        }
                        lastSavedRef.current.providerMappings = nextMappings;
                        setProviderMappings(nextMappings);
                        setSelectedProfileId((prev) => (prev === profileId ? '' : prev));
                        showToast(t.toastProfileDeleted, 'info');
                    },
                });
            });
        },
        [
            formatApiErrorMessage,
            providerMappings,
            requireOwner,
            handleOwnerLockedResponse,
            showToast,
            t.deleteProfileConfirmTitle,
            t.deleteProfileConfirmMsg,
            t.errDeleteProfile,
            t.toastProfileDeleted,
        ]
    );

    // Filtered Inventory
    const filteredInventory = useMemo(() => {
        const q = invSearch.trim().toLowerCase();
        return products.filter((p) => {
            if (q) {
                const hit =
                    p.name.toLowerCase().includes(q) ||
                    p.code.toLowerCase().includes(q) ||
                    (p.dci || '').toLowerCase().includes(q) ||
                    (p.brand || '').toLowerCase().includes(q) ||
                    (p.tags || []).some((tag) => tag.toLowerCase().includes(q));
                if (!hit) return false;
            }
            if (invTagFilter && !(p.tags || []).includes(invTagFilter)) return false;
            const activeB = getActiveProductBatches(p.id, batches);
            const avail = getAvailableStock(p, batches);
            const earliest = activeB.map((b) => b.expiry).filter(Boolean)[0];
            const expStatus = getExpiryStatus(earliest, settings.nearExpiryDays).status;
            if (invStatusFilter === 'custom' && !hasCustomOverride(p)) return false;
            if (invStatusFilter === 'near' && expStatus !== 'near') return false;
            if (invStatusFilter === 'expired' && expStatus !== 'expired') return false;
            if (invStatusFilter === 'low' && avail > 5) return false;
            return true;
        });
    }, [products, batches, invSearch, invTagFilter, invStatusFilter, settings.nearExpiryDays]);

    // Supplier Excel (.xlsx / .xls) & CSV/TSV Import Logic
    const autoMapHeaders = (headers) => {
        const findIdx = (patterns, excludeIdx = -1) => {
            const idx = headers.findIndex(
                (h, i) => i !== excludeIdx && patterns.some((pt) => h.toLowerCase().includes(pt))
            );
            return idx >= 0 ? String(idx) : '';
        };
        const purchaseIdxStr = findIdx(['achat', 'cost', 'buy', 'cout', 'p_achat']);
        const purchaseIdx = purchaseIdxStr === '' ? -1 : Number(purchaseIdxStr);
        let priceIdxStr = findIdx(['price', 'prix', 'tarif'], purchaseIdx);
        if (priceIdxStr === '') {
            priceIdxStr = findIdx(['price', 'prix', 'tarif']);
        }
        setColMapping({
            code: findIdx(['code', 'gtin', 'ean', 'barcode', 'sku']),
            name: findIdx(['name', 'designation', 'product', 'produit']),
            price: priceIdxStr,
            purchasePrice: purchaseIdxStr,
            dci: findIdx(['dci', 'molecule', 'substance', 'generic', 'generique', 'inn']),
            brand: findIdx(['brand', 'marque', 'form', 'lab']),
            tags: findIdx(['tag', 'cat', 'group', 'famille']),
            lot: findIdx(['lot', 'batch']),
            expiry: findIdx(['exp', 'peremp', 'date']),
            stock: findIdx(['qty', 'quant', 'stock', 'qte']),
        });
    };

    const loadCsvText = (text, fileName) => {
        const parsed = parseCsvRobust(text);
        setExcelBuffer(null);
        setCsvData({ ...parsed, sheetNames: [], activeSheet: '', rawCells: null });
        setCsvRawName(fileName);
        setSelectedProfileId('');
        setAddStockOnImport(false);
        autoMapHeaders(parsed.headers);
    };

    const handleImportFile = async (file) => {
        if (!file) return;
        const lower = file.name.toLowerCase();
        try {
            if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
                const buffer = await file.arrayBuffer();
                const parsed = parseSpreadsheetBuffer(buffer);
                setExcelBuffer(buffer);
                setCsvData(parsed);
                setCsvRawName(file.name);
                setSelectedProfileId('');
                setAddStockOnImport(false);
                autoMapHeaders(parsed.headers);
            } else {
                const text = await file.text();
                loadCsvText(text, file.name);
            }
        } catch (err) {
            console.error('Spreadsheet read failed:', err);
            showToast(err?.message || t.errReadSpreadsheet, 'error');
        }
    };

    const handleSheetChange = (sheetName) => {
        if (!excelBuffer) return;
        try {
            const parsed = parseSpreadsheetBuffer(excelBuffer, sheetName);
            setCsvData(parsed);
            setAddStockOnImport(false);
            autoMapHeaders(parsed.headers);
        } catch (err) {
            console.error('Sheet switch failed:', err);
            showToast(err?.message || t.errReadSheet, 'error');
        }
    };

    const getImportFieldValue = useCallback(
        (row, rowIdx, fieldKey) => {
            const colIdxStr = colMapping[fieldKey];
            if (colIdxStr === '' || colIdxStr == null) return '';
            const colIdx = Number(colIdxStr);
            if (csvData?.rawCells && csvData.rawCells[rowIdx]) {
                return extractSpreadsheetCell(
                    csvData.rawCells[rowIdx][colIdx],
                    fieldKey === 'purchasePrice' ? 'price' : fieldKey
                );
            }
            const val = (row[colIdx] || '').trim();
            if (fieldKey === 'expiry') return normalizeExcelDate(val);
            return val;
        },
        [csvData, colMapping]
    );

    const buildImportPayloadRows = useCallback(() => {
        if (!csvData) return [];
        return csvData.rows.map((row, rIdx) => {
            const code = getImportFieldValue(row, rIdx, 'code');
            const name = getImportFieldValue(row, rIdx, 'name');
            const rawPrice = getImportFieldValue(row, rIdx, 'price');
            const parsedPrice = normalizeNumericValue(rawPrice);
            const rawPurchasePrice = getImportFieldValue(row, rIdx, 'purchasePrice');
            const parsedPurchasePrice = normalizeNumericValue(rawPurchasePrice);
            const dci = String(getImportFieldValue(row, rIdx, 'dci') || '').trim();
            const brand = getImportFieldValue(row, rIdx, 'brand');
            const rawTags = getImportFieldValue(row, rIdx, 'tags');
            const lot = getImportFieldValue(row, rIdx, 'lot');
            const expiry = getImportFieldValue(row, rIdx, 'expiry');
            const rawStock = getImportFieldValue(row, rIdx, 'stock');
            const parsedStock = normalizeNumericValue(rawStock);
            const parsed = code ? parseScannedCode(code) : { format: 'Manual', altCodes: [] };
            return {
                code,
                name,
                providerPrice: Number.isNaN(parsedPrice) ? rawPrice : parsedPrice,
                purchasePrice: Number.isNaN(parsedPurchasePrice) ? null : parsedPurchasePrice,
                dci,
                brand,
                tags: rawTags
                    ? rawTags
                          .split(/[,|]/)
                          .map((s) => s.trim())
                          .filter(Boolean)
                    : [],
                lot,
                expiry,
                stock: Number.isNaN(parsedStock) ? 0 : parsedStock,
                format: parsed.format,
                altCodes: parsed.altCodes || [],
            };
        });
    }, [csvData, getImportFieldValue]);

    useEffect(() => {
        const missingRequired =
            colMapping.code === '' ||
            colMapping.code == null ||
            colMapping.name === '' ||
            colMapping.name == null ||
            colMapping.price === '' ||
            colMapping.price == null;
        if (!csvData || missingRequired) {
            previewReqIdRef.current += 1;
            setDryRunSummary(null);
            return;
        }
        let cancelled = false;
        const reqId = ++previewReqIdRef.current;
        const rows = buildImportPayloadRows();
        getPharmaApi()
            .previewImportProducts(rows)
            .then((res) => {
                if (cancelled || reqId !== previewReqIdRef.current) return;
                setDryRunSummary({
                    newCount: res?.newCount ?? 0,
                    updateCount: res?.updateCount ?? 0,
                    customPreserved: res?.customPreserved ?? 0,
                    invalidCount: res?.invalidCount ?? 0,
                });
            })
            .catch((err) => {
                if (cancelled || reqId !== previewReqIdRef.current) return;
                console.error('Import preview failed:', err);
                setDryRunSummary(null);
            });
        return () => {
            cancelled = true;
        };
    }, [csvData, colMapping, products, buildImportPayloadRows]);

    const executeCsvImport = async () => {
        if (!dryRunSummary || !csvData || importBusy) return;
        setImportBusy(true);
        const rows = buildImportPayloadRows();
        try {
            const res = await getPharmaApi().importProductsUpsert(rows, {
                updateExistingNames,
                stockMode: addStockOnImport ? 'add' : 'keep',
            });
            if (res?.errorCode === 'OWNER_LOCKED') {
                handleOwnerLockedResponse(res);
                return;
            }
            if (res?.state) applyDatabaseState(res.state);
            if (res?.ok) {
                setAddStockOnImport(false);
                showToast(t.importSuccess);
            }
        } catch (err) {
            console.error('Supplier import failed:', err);
            showToast(formatApiErrorMessage(err, t.errImportFailed), 'error');
        } finally {
            setImportBusy(false);
        }
    };

    // Backup, Restore, Reset Demo, Clear All
    const handleOpenBackupDir = useCallback(() => {
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().openBackupDir();
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (res?.errorCode === 'HOST_ONLY') {
                    showToast(formatApiErrorMessage(res, t.errHostOnly), 'error');
                }
            } catch (err) {
                console.error('Open backup dir failed:', err);
                showToast(formatApiErrorMessage(err, t.errBackupFailed), 'error');
            }
        });
    }, [formatApiErrorMessage, requireOwner, handleOwnerLockedResponse, showToast, t.errBackupFailed, t.errHostOnly]);

    const handleBackupNow = () => {
        requireOwner(async () => {
            if (backupBusy) return;
            setBackupBusy(true);
            try {
                const res = await getPharmaApi().backupNow();
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (res?.errorCode === 'HOST_ONLY') {
                    showToast(formatApiErrorMessage(res, t.errHostOnly), 'error');
                    return;
                }
                if (res?.fileName) {
                    showToast(t.toastBackupSaved.replace('{file}', res.fileName));
                }
            } catch (err) {
                console.error('Backup failed:', err);
                showToast(formatApiErrorMessage(err, t.errBackupFailed), 'error');
            } finally {
                setBackupBusy(false);
            }
        });
    };

    const handleRestoreBackup = () => {
        requireOwner(() => {
            setConfirmDialog({
                title: t.restoreConfirmTitle,
                message: t.restoreConfirmMsg,
                danger: false,
                onConfirm: async () => {
                    setConfirmDialog(null);
                    setBackupBusy(true);
                    try {
                        const res = await getPharmaApi().restoreBackup();
                        if (res?.canceled) return;
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (res?.errorCode === 'HOST_ONLY') {
                            showToast(formatApiErrorMessage(res, t.errHostOnly), 'error');
                            return;
                        }
                        if (res?.ok && res.state) {
                            applyDatabaseState(res.state);
                            setBasket([]);
                            setCashGiven('');
                            setActiveProductId(null);
                            setLastParsedScan(null);
                            refreshTodaySummary();
                            showToast(t.toastRestoredFrom.replace('{file}', res.restoredFrom));
                        }
                    } catch (err) {
                        console.error('Restore failed:', err);
                        showToast(formatApiErrorMessage(err, t.errRestoreFailed), 'error');
                    } finally {
                        setBackupBusy(false);
                    }
                },
            });
        });
    };

    const handleRestoreJson = async (data) => {
        requireOwner(async () => {
            try {
                const res = await getPharmaApi().restoreJsonState(data);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return;
                }
                if (!res?.ok) {
                    showToast(formatApiErrorMessage(res, t.errInvalidJsonBackup), 'error');
                    return;
                }
                if (res.state) applyDatabaseState(res.state);
                setBasket([]);
                setCashGiven('');
                setActiveProductId(null);
                setLastParsedScan(null);
                refreshTodaySummary();
                showToast(t.toastBackupRestored);
            } catch (err) {
                console.error('JSON restore failed:', err);
                showToast(formatApiErrorMessage(err, t.errInvalidJsonBackup), 'error');
            }
        });
    };

    const handleRequestResetDemo = () => {
        requireOwner(() => {
            setConfirmDialog({
                title: t.resetDemo,
                message: t.resetDemoConfirmMsg,
                danger: false,
                onConfirm: async () => {
                    setConfirmDialog(null);
                    try {
                        const res = await getPharmaApi().resetDemoData();
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (!res?.ok) {
                            showToast(formatApiErrorMessage(res, t.errResetDemo), 'error');
                            return;
                        }
                        if (res.state) applyDatabaseState(res.state);
                        setBasket([]);
                        setCashGiven('');
                        setActiveProductId(null);
                        setLastParsedScan(null);
                        refreshTodaySummary();
                        showToast(t.toastDemoRestored);
                    } catch (err) {
                        console.error('Reset demo failed:', err);
                        showToast(formatApiErrorMessage(err, t.errResetDemo), 'error');
                    }
                },
            });
        });
    };

    const handleRequestClearAll = () => {
        requireOwner(() => {
            setConfirmDialog({
                title: t.clearAll,
                message: t.clearAllConfirmMsg,
                danger: true,
                onConfirm: async () => {
                    setConfirmDialog(null);
                    try {
                        const res = await getPharmaApi().clearAllData();
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (!res?.ok) {
                            showToast(formatApiErrorMessage(res, t.errClearAll), 'error');
                            return;
                        }
                        if (res.state) applyDatabaseState(res.state);
                        setBasket([]);
                        setCashGiven('');
                        setActiveProductId(null);
                        setLastParsedScan(null);
                        refreshTodaySummary();
                        showToast(t.toastAllDataCleared, 'info');
                    } catch (err) {
                        console.error('Clear all failed:', err);
                        showToast(formatApiErrorMessage(err, t.errClearAll), 'error');
                    }
                },
            });
        });
    };

    const exportFullBackup = () => {
        requireOwner(() => {
            downloadFile(
                JSON.stringify({ exportedAt: new Date().toISOString(), products, batches, providerMappings, settings }, null, 2),
                `pharmascan-backup-${new Date().toISOString().slice(0, 10)}.json`,
                'application/json'
            );
            showToast(t.toastJsonExported);
        });
    };

    const exportInventoryCsv = () => {
        requireOwner(() => {
            const header = ['Code', 'Format', 'Produit', 'DCI', 'Marque', 'Tags', 'PrixFournisseur', 'PrixPerso', 'PrixVente', 'Stock', 'Notes'];
            const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
            const lines = [
                header.join(','),
                ...products.map((p) =>
                    [
                        esc(p.code),
                        esc(p.format),
                        esc(p.name),
                        esc(p.dci),
                        esc(p.brand),
                        esc((p.tags || []).join('|')),
                        p.providerPrice,
                        p.customPrice ?? '',
                        getFinalPrice(p),
                        p.stock,
                        esc(p.notes),
                    ].join(',')
                ),
            ];
            downloadFile(
                '\uFEFF' + lines.join('\n'),
                `pharmascan-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
                'text/csv;charset=utf-8;'
            );
            showToast(t.toastCsvExported);
        });
    };

    // Privacy safeguard: clear cached financial reports whenever locked
    useEffect(() => {
        if (!isOwnerLocked) return;
        reportsReqIdRef.current += 1;
        setReportData(null);
        setDbStats(null);
        setReportLoading(false);
    }, [isOwnerLocked]);

    // Race-safe shared loader for Reports & DB health stats
    const loadReportsData = useCallback(
        async (months = reportMonths) => {
            if (isOwnerLockedRef.current) return;
            const reqId = (reportsReqIdRef.current += 1);
            setReportLoading(true);
            try {
                const api = getPharmaApi();
                const [statsRes, dbRes] = await Promise.all([
                    api.getPeriodStatistics(months),
                    api.getDatabaseStats(),
                ]);
                if (reqId !== reportsReqIdRef.current || isOwnerLockedRef.current) return;
                if (statsRes?.errorCode === 'OWNER_LOCKED' || dbRes?.errorCode === 'OWNER_LOCKED') {
                    setReportData(null);
                    setDbStats(null);
                    handleOwnerLockedResponse(statsRes?.errorCode === 'OWNER_LOCKED' ? statsRes : dbRes);
                    return;
                }
                if (statsRes?.ok) setReportData(statsRes);
                if (dbRes?.ok) setDbStats(dbRes);
            } catch (err) {
                if (reqId !== reportsReqIdRef.current || isOwnerLockedRef.current) return;
                console.error('Failed to load reports:', err);
                showToast(formatApiErrorMessage(err, t.errLoadReports), 'error');
            } finally {
                if (reqId === reportsReqIdRef.current) {
                    setReportLoading(false);
                }
            }
        },
        [formatApiErrorMessage, reportMonths, handleOwnerLockedResponse, showToast, t.errLoadReports]
    );

    useEffect(() => {
        if (!isHydrated || activeView !== 'reports' || isOwnerLocked) return;
        loadReportsData(reportMonths);
    }, [isHydrated, activeView, isOwnerLocked, reportMonths, loadReportsData]);

    const handleRequestPruneDb = () => {
        if (pruneBusy) return;
        requireOwner(() => {
            setConfirmDialog({
                title: t.archiveConfirmTitle,
                message: t.archiveConfirmMsg,
                danger: false,
                onConfirm: async () => {
                    if (pruneBusy) return;
                    setConfirmDialog(null);
                    setPruneBusy(true);
                    try {
                        const res = await getPharmaApi().pruneOldRecords({
                            retentionMonths: 13,
                            forceCompact: true,
                        });
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (!res?.ok) {
                            showToast(formatApiErrorMessage(res, t.errArchiveDb), 'error');
                            return;
                        }
                        await loadReportsData(reportMonths);
                        showToast(t.archiveSuccessToast);
                    } catch (err) {
                        console.error('Archive & compact failed:', err);
                        showToast(formatApiErrorMessage(err, t.errArchiveDb), 'error');
                    } finally {
                        setPruneBusy(false);
                    }
                },
            });
        });
    };

    const runUpdateLanConfig = useCallback(
        async (patch) => {
            try {
                const res = await getPharmaApi().updateLanConfig(patch);
                if (res?.errorCode === 'OWNER_LOCKED') {
                    handleOwnerLockedResponse(res);
                    return res;
                }
                if (!res?.ok) {
                    showToast(formatApiErrorMessage(res, t.lanSaveError), 'error');
                    return res;
                }
                const prevMode = lanConfig?.lanMode;
                lanStatusSeqRef.current += 1;
                if (res.config) setLanConfig(res.config);
                if (res.status) setLanStatus(res.status);
                lastStateRevRef.current = 0;
                prevLanStateRef.current = res.status?.state ?? null;
                if (
                    (patch?.lanMode && patch.lanMode !== prevMode) ||
                    patch?.hostAddress !== undefined
                ) {
                    setBasket([]);
                    setCashGiven('');
                    setActiveProductId(null);
                    setLastParsedScan(null);
                    setReportData(null);
                    setDbStats(null);
                    setTodaySummary({
                        date: getLocalDateStamp(),
                        saleCount: 0,
                        totalUnits: 0,
                        totalRevenue: 0,
                        sales: [],
                    });
                }
                showToast(t.lanSavedToast);
                try {
                    const dir = await getPharmaApi().getBackupDir();
                    setBackupDir(dir || '');
                } catch {
                    setBackupDir('');
                }
                try {
                    const data = await getPharmaApi().getAllState();
                    applyDatabaseState(data);
                    refreshTodaySummary();
                } catch {
                    // Offline banner handles disconnected client cleanly without leaving Settings
                }
                return res;
            } catch (err) {
                console.error('Update LAN config failed:', err);
                showToast(formatApiErrorMessage(err, t.lanSaveError), 'error');
                return { ok: false, errorCode: err?.code, message: err?.message };
            }
        },
        [
            applyDatabaseState,
            formatApiErrorMessage,
            handleOwnerLockedResponse,
            lanConfig?.lanMode,
            refreshTodaySummary,
            showToast,
            t.lanSaveError,
            t.lanSavedToast,
        ]
    );

    const handleUpdateLanConfig = useCallback(
        async (patch) => {
            const allowOfflineRecovery = isClientMode && isLanOffline;
            if (isOwnerLocked && !allowOfflineRecovery) {
                requireOwner(() => {
                    runUpdateLanConfig(patch);
                });
                return { ok: false, errorCode: 'OWNER_LOCKED' };
            }
            return await runUpdateLanConfig(patch);
        },
        [isClientMode, isLanOffline, isOwnerLocked, requireOwner, runUpdateLanConfig]
    );

    const handleRegeneratePairingKey = useCallback(() => {
        requireOwner(() => {
            setConfirmDialog({
                title: t.lanRegenerateConfirmTitle,
                message: t.lanRegenerateConfirmMsg,
                danger: true,
                onConfirm: async () => {
                    setConfirmDialog(null);
                    try {
                        const res = await getPharmaApi().regeneratePairingKey();
                        if (res?.errorCode === 'OWNER_LOCKED') {
                            handleOwnerLockedResponse(res);
                            return;
                        }
                        if (!res?.ok) {
                            showToast(formatApiErrorMessage(res, t.lanSaveError), 'error');
                            return;
                        }
                        if (res.config) setLanConfig(res.config);
                        if (res.status) setLanStatus(res.status);
                        showToast(t.lanKeyRegeneratedToast);
                    } catch (err) {
                        console.error('Regenerate pairing key failed:', err);
                        showToast(formatApiErrorMessage(err, t.lanSaveError), 'error');
                    }
                },
            });
        });
    }, [
        formatApiErrorMessage,
        handleOwnerLockedResponse,
        requireOwner,
        showToast,
        t.lanKeyRegeneratedToast,
        t.lanRegenerateConfirmMsg,
        t.lanRegenerateConfirmTitle,
        t.lanSaveError,
    ]);

    const handleTestLanConnection = useCallback(async (payload) => {
        try {
            return await getPharmaApi().testLanConnection(payload);
        } catch (err) {
            return {
                ok: false,
                errorCode: err?.code,
                message: err?.message,
            };
        }
    }, []);

    const handleReconnectLan = useCallback(async () => {
        lanStatusSeqRef.current += 1;
        try {
            const nextStatus = await getPharmaApi().reconnectLan?.();
            if (nextStatus && typeof nextStatus === 'object') {
                setLanStatus(nextStatus);
            }
        } catch {
            // Ignore when unavailable
        }
    }, []);

    const navItems = [
        { id: 'scan', label: t.navScan, icon: ScanBarcode },
        { id: 'inventory', label: t.navInventory, icon: Package },
        { id: 'import', label: t.navImport, icon: Upload },
        { id: 'reports', label: t.navReports, icon: BarChart3 },
        { id: 'settings', label: t.navSettings, icon: Settings },
    ];
    const currentNav = navItems.find((n) => n.id === activeView) || navItems[0];

    if (!isHydrated) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-[#0F172A] p-6">
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 max-w-sm w-full text-center shadow-sm space-y-4">
                    <div
                        className={`w-12 h-12 rounded-xl border flex items-center justify-center mx-auto ${
                            loadError
                                ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                                : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                        }`}
                    >
                        {loadError ? <AlertTriangle className="w-6 h-6" /> : <ScanBarcode className="w-6 h-6 animate-pulse" />}
                    </div>
                    {loadError ? (
                        <>
                            <h2 className="text-base font-bold text-[#0F172A]">{t.dbErrorTitle}</h2>
                            <p className="text-xs text-[#475569] leading-relaxed">{loadError}</p>
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                <button
                                    onClick={() => hydrateFromDatabase()}
                                    className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold shadow-xs transition-colors"
                                >
                                    {t.retryBtn}
                                </button>
                                {isClientMode && (
                                    <button
                                        onClick={() => {
                                            lastSavedRef.current = { providerMappings, settings };
                                            setLoadError(null);
                                            setIsHydrated(true);
                                            setActiveView('settings');
                                        }}
                                        className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] text-xs font-bold transition-colors"
                                    >
                                        {t.lanOpenSettingsBtn}
                                    </button>
                                )}
                            </div>
                        </>
                    ) : (
                        <p className="text-sm font-semibold text-[#475569]">{t.loadingDb}</p>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A] font-sans antialiased selection:bg-[#ECFDF5] selection:text-[#047857]">
            {sidebarOpen && (
                <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />
            )}

            {/* LEFT SIDEBAR */}
            <aside
                className={`fixed lg:static inset-y-0 start-0 border-e z-40 w-[240px] bg-white border-[#E2E8F0] flex flex-col transition-transform duration-200 shrink-0 ${
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
                }`}
            >
                <div className="h-16 px-4 flex items-center gap-3 border-b border-[#E2E8F0]">
                    <div className="w-9 h-9 rounded-xl bg-[#059669] text-white flex items-center justify-center shadow-xs shrink-0">
                        <ScanBarcode className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="font-bold text-[15px] tracking-tight text-[#0F172A] leading-none">{t.appName}</div>
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                            {t.counterBadge}
                        </span>
                    </div>
                </div>

                <nav className="flex-1 px-3 py-4 space-y-1">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        return (
                            <button
                                key={item.id}
                                onClick={() => {
                                    setActiveView(item.id);
                                    setSidebarOpen(false);
                                }}
                                className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${
                                    active
                                        ? 'bg-[#ECFDF5] text-[#059669]'
                                        : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                                }`}
                            >
                                {active && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[#059669]" />}
                                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#059669]' : 'text-[#94A3B8]'}`} />
                                <span className="truncate">{item.label}</span>
                                {item.id === 'inventory' && (
                                    <span className={`ms-auto text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${active ? 'bg-white text-[#059669]' : 'bg-[#F1F5F9] text-[#475569]'}`}>
                                        {stats.total}
                                    </span>
                                )}
                                {item.id === 'reports' && isOwnerLocked && (
                                    <Lock className="w-3.5 h-3.5 ms-auto text-[#DC2626] shrink-0" />
                                )}
                            </button>
                        );
                    })}
                </nav>

                <div className="p-3.5 border-t border-[#E2E8F0] space-y-2.5 bg-slate-50/50">
                    {(isHostMode || isClientMode) && (
                        <div
                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
                                (isHostMode && lanStatus?.state === 'hosting') ||
                                (isClientMode && lanStatus?.state === 'connected')
                                    ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                                    : isClientMode && lanStatus?.state === 'connecting'
                                      ? 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                                      : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                            }`}
                        >
                            {(isHostMode && lanStatus?.state === 'hosting') ||
                            (isClientMode && lanStatus?.state === 'connected') ? (
                                <Wifi className="w-3.5 h-3.5 shrink-0" />
                            ) : isClientMode && lanStatus?.state === 'connecting' ? (
                                <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                            ) : (
                                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <div className="min-w-0">
                                <div className="truncate">
                                    {isHostMode
                                        ? lanStatus?.state === 'hosting'
                                            ? t.lanStatusHosting
                                            : t.lanStatusHostError
                                        : lanStatus?.state === 'connected'
                                          ? t.lanStatusConnected
                                          : lanStatus?.state === 'connecting'
                                            ? t.lanStatusConnecting
                                            : lanStatus?.state === 'unauthorized'
                                              ? t.lanStatusUnauthorized
                                              : lanStatus?.state === 'reconnecting'
                                                ? t.lanStatusReconnecting
                                                : t.lanStatusOffline}
                                </div>
                                {isHostMode && lanStatus?.state === 'hosting' && (
                                    <div className="text-[10px] font-medium text-[#047857] tabular-nums truncate">
                                        {t.lanConnectedClients.replace('{count}', String(lanStatus?.connectedClients || 0))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                    <div
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-semibold ${
                            scannerActive
                                ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                                : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                        }`}
                    >
                        <span className="relative flex h-2.5 w-2.5 shrink-0">
                            {scannerActive && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#059669] opacity-60" />}
                            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${scannerActive ? 'bg-[#059669]' : 'bg-[#94A3B8]'}`} />
                        </span>
                        <span className="truncate">{scannerActive ? t.scannerConnected : t.scannerPaused}</span>
                    </div>
                </div>
            </aside>

            {/* MAIN CONTENT SHELL */}
            <div className="flex-1 flex flex-col min-w-0">
                <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
                    <div className="flex items-center gap-3 min-w-0">
                        <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">
                            <Menu className="w-5 h-5" />
                        </button>
                        <div className="flex items-center gap-2 text-sm min-w-0">
                            <span className="text-slate-400 font-medium hidden sm:inline">{t.appName}</span>
                            <span className="text-slate-300 hidden sm:inline">/</span>
                            <h1 className="font-bold text-[#0F172A] truncate">{currentNav.label}</h1>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        {activeView === 'scan' && (
                            <div className="hidden xl:flex items-center gap-3 text-[11px] text-slate-500 me-2">
                                <span className="flex items-center gap-1">
                                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">/</kbd>
                                    {t.shortcutSearch}
                                </span>
                                <span className="flex items-center gap-1">
                                    <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">Esc</kbd>
                                    {t.shortcutClear}
                                </span>
                                {activeProduct && (
                                    <span className="flex items-center gap-1">
                                        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-bold text-slate-600">E</kbd>
                                        {t.shortcutEdit}
                                    </span>
                                )}
                            </div>
                        )}

                        {activeView === 'scan' && (
                            <button
                                onClick={() => setSimDockOpen((v) => !v)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                                    simDockOpen
                                        ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                                        : 'bg-white text-slate-600 border-[#E2E8F0] hover:bg-slate-50'
                                }`}
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>{t.simDockToggle}</span>
                                {simDockOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                        )}

                        {/* Owner PIN Lock/Unlock Pill */}
                        {!ownerAuth.hasPin ? (
                            <button
                                onClick={() => setActiveView('settings')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] hover:border-[#059669] hover:text-[#059669] transition-colors"
                            >
                                <Unlock className="w-3.5 h-3.5" />
                                <span>{t.ownerNoPinBadge}</span>
                            </button>
                        ) : ownerAuth.unlocked ? (
                            <button
                                onClick={handleLockNow}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] hover:bg-white hover:text-[#DC2626] hover:border-[#FECACA] transition-colors"
                                title={t.ownerLockNow}
                            >
                                <Unlock className="w-3.5 h-3.5" />
                                <span>{t.ownerUnlockedBadge}</span>
                            </button>
                        ) : (
                            <button
                                onClick={() => setPinModalOpen(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:bg-[#DC2626] hover:text-white transition-colors"
                            >
                                <Lock className="w-3.5 h-3.5" />
                                <span>{t.ownerLockedBadge}</span>
                            </button>
                        )}

                        <button
                            onClick={() => setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))}
                            className={`p-2 rounded-lg border transition-colors ${
                                settings.audioEnabled
                                    ? 'bg-white border-[#E2E8F0] text-[#059669] hover:bg-[#ECFDF5]'
                                    : 'bg-slate-50 border-[#E2E8F0] text-slate-400 hover:text-slate-600'
                            }`}
                            title={t.audioLabel}
                        >
                            {settings.audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                        </button>
                    </div>
                </header>

                {(showClientAlertBanner || showHostErrorBanner) && (
                    <div className="bg-[#FEF2F2] border-b border-[#FECACA] text-[#DC2626] px-4 lg:px-8 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3 max-w-7xl mx-auto">
                            <div className="flex items-start gap-2.5 min-w-0">
                                {showHostErrorBanner ? (
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                                ) : (
                                    <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                                )}
                                <div className="min-w-0 text-xs">
                                    <div className="font-bold text-[#DC2626]">
                                        {showHostErrorBanner
                                            ? t.lanHostErrorBannerTitle
                                            : isLanUnauthorized
                                              ? t.lanUnauthorizedBannerTitle
                                              : t.lanOfflineBannerTitle}
                                    </div>
                                    <div className="text-[#B91C1C] leading-snug mt-0.5">
                                        {showHostErrorBanner
                                            ? lanStatus?.lastError || t.lanStatusHostError
                                            : isLanUnauthorized
                                              ? t.lanUnauthorizedBannerDesc
                                              : t.lanOfflineBannerDesc}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {showClientAlertBanner && (
                                    <button
                                        type="button"
                                        onClick={handleReconnectLan}
                                        className="px-3 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                                    >
                                        <RefreshCw className="w-3.5 h-3.5" />
                                        <span>{t.lanReconnectBtn}</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setActiveView('settings')}
                                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#DC2626] border border-[#FECACA] text-xs font-bold transition-colors"
                                >
                                    {t.lanOpenSettingsBtn}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                <main className={`flex-1 p-4 lg:p-8 w-full mx-auto ${activeView === 'scan' ? 'max-w-7xl' : 'max-w-6xl'}`}>
                    {activeView === 'scan' && (
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                            <div className={`${basketOpen ? 'xl:col-span-8' : 'xl:col-span-12'} min-w-0`}>
                                <CounterView
                                    t={t}
                                    settings={settings}
                                    simDockOpen={simDockOpen}
                                    searchInputRef={searchInputRef}
                                    manualQuery={manualQuery}
                                    setManualQuery={setManualQuery}
                                    showDropdown={showDropdown}
                                    setShowDropdown={setShowDropdown}
                                    setInputFocused={setInputFocused}
                                    manualMatches={manualMatches}
                                    handleScan={handleScan}
                                    activeProduct={activeProduct}
                                    activeBatches={activeBatches}
                                    activeAvailableStock={activeAvailableStock}
                                    lastParsedScan={lastParsedScan}
                                    inlineTagInput={inlineTagInput}
                                    setInlineTagInput={setInlineTagInput}
                                    showInlineTag={showInlineTag}
                                    setShowInlineTag={setShowInlineTag}
                                    addInlineTag={addInlineTag}
                                    removeInlineTag={removeInlineTag}
                                    adjustProductStock={adjustProductStock}
                                    adjustBatchQty={adjustBatchQty}
                                    autoAddToBasket={autoAddToBasket}
                                    addToBasket={addToBasket}
                                    setEditModalProduct={(p) => requireOwner(() => setEditModalProduct(p))}
                                    setAddBatchModal={(payload) => requireOwner(() => setAddBatchModal(payload))}
                                    onClearActive={() => {
                                        setActiveProductId(null);
                                        setLastParsedScan(null);
                                    }}
                                    onSelectHistoryItem={(productId, parsed) => {
                                        setActiveProductId(productId);
                                        setLastParsedScan(parsed);
                                    }}
                                    stats={stats}
                                    scanHistory={scanHistory}
                                    isOwnerLocked={isOwnerLocked}
                                    todaySummary={todaySummary}
                                    dailyLogOpen={dailyLogOpen}
                                    onToggleDailyLog={() => setDailyLogOpen((v) => !v)}
                                    inStockGenerics={inStockGenerics}
                                    onSelectGeneric={(alt) => {
                                        setActiveProductId(alt.id);
                                        setLastParsedScan(null);
                                    }}
                                    onJumpToInventoryFilter={handleJumpToInventoryFilter}
                                    findProductByParsed={findProductByParsed}
                                />
                            </div>
                            <CounterBasket
                                t={t}
                                settings={settings}
                                products={products}
                                batches={batches}
                                basket={basket}
                                basketOpen={basketOpen}
                                setBasketOpen={setBasketOpen}
                                autoAddToBasket={autoAddToBasket}
                                setAutoAddToBasket={setAutoAddToBasket}
                                basketTotal={basketTotal}
                                basketUnitCount={basketUnitCount}
                                cashGiven={cashGiven}
                                setCashGiven={setCashGiven}
                                cashGivenNum={cashGivenNum}
                                cashInsufficient={cashInsufficient}
                                changeDue={changeDue}
                                remainingDue={remainingDue}
                                saleBusy={saleBusy}
                                setInputFocused={setInputFocused}
                                updateBasketQty={updateBasketQty}
                                removeBasketItem={removeBasketItem}
                                clearBasket={clearBasket}
                                handleConfirmSale={handleConfirmSale}
                                lanOffline={isLanOffline}
                            />
                        </div>
                    )}

                    {activeView === 'inventory' && (
                        <InventoryView
                            t={t}
                            settings={settings}
                            stats={stats}
                            batches={batches}
                            allTags={allTags}
                            invSearch={invSearch}
                            setInvSearch={setInvSearch}
                            invTagFilter={invTagFilter}
                            setInvTagFilter={setInvTagFilter}
                            invStatusFilter={invStatusFilter}
                            setInvStatusFilter={setInvStatusFilter}
                            filteredInventory={filteredInventory}
                            onAddProduct={() =>
                                requireOwner(() =>
                                    setQuickAddModal({
                                        parsed: {
                                            lookupCode: '',
                                            format: 'Manual',
                                            altCodes: [],
                                            gtin: '',
                                            lot: '',
                                            expiry: '',
                                            serial: '',
                                            prefill: null,
                                        },
                                    })
                                )
                            }
                            onOpenInCounter={(productId, parsed) => {
                                setActiveProductId(productId);
                                setLastParsedScan(parsed);
                                setActiveView('scan');
                            }}
                            onEditProduct={(p) => requireOwner(() => setEditModalProduct(p))}
                            onDeleteProduct={deleteProduct}
                            isOwnerLocked={isOwnerLocked}
                        />
                    )}

                    {activeView === 'import' && (
                        <ImportView
                            t={t}
                            csvRawName={csvRawName}
                            csvData={csvData}
                            isDraggingImport={isDraggingImport}
                            setIsDraggingImport={setIsDraggingImport}
                            colMapping={colMapping}
                            setColMapping={setColMapping}
                            providerMappings={providerMappings}
                            setProviderMappings={setProviderMappings}
                            supplierProfileName={supplierProfileName}
                            setSupplierProfileName={setSupplierProfileName}
                            selectedProfileId={selectedProfileId}
                            setSelectedProfileId={setSelectedProfileId}
                            onDeleteProfile={handleDeleteProviderProfile}
                            onSaveProfile={handleSaveProviderProfile}
                            updateExistingNames={updateExistingNames}
                            setUpdateExistingNames={setUpdateExistingNames}
                            addStockOnImport={addStockOnImport}
                            setAddStockOnImport={setAddStockOnImport}
                            dryRunSummary={dryRunSummary}
                            loadCsvText={loadCsvText}
                            handleImportFile={handleImportFile}
                            handleSheetChange={handleSheetChange}
                            executeCsvImport={executeCsvImport}
                            importBusy={importBusy}
                            showToast={showToast}
                            isOwnerLocked={isOwnerLocked}
                            onRequestUnlock={() => setPinModalOpen(true)}
                        />
                    )}

                    {activeView === 'reports' && (
                        <ReportsView
                            t={t}
                            currency={settings.currency}
                            isOwnerLocked={isOwnerLocked}
                            onRequestUnlock={() => setPinModalOpen(true)}
                            reportMonths={reportMonths}
                            onChangeMonths={setReportMonths}
                            reportData={reportData}
                            dbStats={dbStats}
                            reportLoading={reportLoading}
                            pruneBusy={pruneBusy}
                            onRefresh={() => loadReportsData(reportMonths)}
                            onRequestPrune={handleRequestPruneDb}
                            isClientMode={isClientMode}
                        />
                    )}

                    {activeView === 'settings' && (
                        <SettingsView
                            t={t}
                            settings={settings}
                            setSettings={setSettings}
                            ownerAuth={ownerAuth}
                            isOwnerLocked={isOwnerLocked}
                            onRequestUnlock={() => setPinModalOpen(true)}
                            onLockNow={handleLockNow}
                            onSetOwnerPin={handleSetOwnerPin}
                            onDisableOwnerPin={handleDisableOwnerPin}
                            onSetAutoLockMinutes={handleSetAutoLockMinutes}
                            backupDir={backupDir}
                            backupBusy={backupBusy}
                            handleBackupNow={handleBackupNow}
                            onOpenBackupDir={handleOpenBackupDir}
                            handleRestoreBackup={handleRestoreBackup}
                            exportFullBackup={exportFullBackup}
                            exportInventoryCsv={exportInventoryCsv}
                            onRestoreJson={handleRestoreJson}
                            onRequestResetDemo={handleRequestResetDemo}
                            onRequestClearAll={handleRequestClearAll}
                            showToast={showToast}
                            lanConfig={lanConfig}
                            lanStatus={lanStatus}
                            isClientMode={isClientMode}
                            isLanOffline={isLanOffline}
                            onUpdateLanConfig={handleUpdateLanConfig}
                            onRegeneratePairingKey={handleRegeneratePairingKey}
                            onTestLanConnection={handleTestLanConnection}
                            onReconnectLan={handleReconnectLan}
                        />
                    )}
                </main>
            </div>

            {/* MODALS */}
            {quickAddModal && (
                <QuickAddModal
                    parsed={quickAddModal.parsed}
                    currency={settings.currency}
                    t={t}
                    onClose={() => setQuickAddModal(null)}
                    onSave={saveQuickAdd}
                />
            )}
            {editModalProduct && (
                <EditProductModal
                    product={editModalProduct}
                    batches={batches.filter((b) => b.productId === editModalProduct.id)}
                    currency={settings.currency}
                    t={t}
                    onClose={() => setEditModalProduct(null)}
                    onSave={saveEditedProduct}
                />
            )}
            {addBatchModal && (
                <AddBatchModal
                    product={addBatchModal.product}
                    initialBatch={addBatchModal.initialBatch}
                    currency={settings.currency}
                    t={t}
                    onClose={() => setAddBatchModal(null)}
                    onSave={saveSingleBatch}
                />
            )}
            <ConfirmDialog dialog={confirmDialog} t={t} onCancel={() => setConfirmDialog(null)} />
            {pinModalOpen && (
                <OwnerPinModal t={t} onClose={closePinModal} onUnlock={handleUnlockSubmit} />
            )}

            {toast && (
                <div
                    className={`fixed bottom-5 end-5 z-50 text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 ${
                        toast.type === 'error'
                            ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                            : 'bg-[#0F172A] text-white'
                    }`}
                >
                    {toast.type === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
                    ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#A7F3D0]" />
                    )}
                    <span>{toast.msg}</span>
                </div>
            )}
        </div>
    );
}
