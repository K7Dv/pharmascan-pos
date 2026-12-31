import React from 'react';
import {
    AlertTriangle,
    Box,
    Calendar,
    ChevronDown,
    ChevronUp,
    Clock,
    Edit3,
    Layers,
    Lock,
    Package,
    Plus,
    ScanBarcode,
    Search,
    ShoppingBag,
    X,
} from 'lucide-react';
import { parseScannedCode } from '../utils/scanner.js';
import {
    doesScanMatchProduct,
    formatPrice,
    getExpiryStatus,
    getFinalPrice,
    getFormatBadgeStyle,
    getTagStyle,
    hasCustomOverride,
    isProductAllExpired,
    isScannedBatchNew,
    isScannedBoxExpired,
} from '../utils/helpers.js';

export default function CounterView({
    t,
    isRtl,
    settings,
    simDockOpen,
    searchInputRef,
    manualQuery,
    setManualQuery,
    showDropdown,
    setShowDropdown,
    setInputFocused,
    manualMatches,
    handleScan,
    activeProduct,
    activeBatches,
    activeAvailableStock,
    lastParsedScan,
    inlineTagInput,
    setInlineTagInput,
    showInlineTag,
    setShowInlineTag,
    addInlineTag,
    removeInlineTag,
    adjustProductStock,
    adjustBatchQty,
    autoAddToBasket,
    addToBasket,
    setEditModalProduct,
    setAddBatchModal,
    onClearActive,
    onSelectHistoryItem,
    stats,
    scanHistory,
    isOwnerLocked = false,
    todaySummary = null,
    dailyLogOpen = false,
    onToggleDailyLog,
    inStockGenerics = [],
    onSelectGeneric,
    onJumpToInventoryFilter,
    findProductByParsed,
}) {
    const visibleHistory = scanHistory.slice(0, 6);
    const scanMatchesActive = doesScanMatchProduct(lastParsedScan, activeProduct);
    const activeScannedExpired = scanMatchesActive && isScannedBoxExpired(lastParsedScan);
    const activeAllExpired = activeProduct ? isProductAllExpired(activeProduct.id, activeBatches) : false;
    const isBlockedExpired = activeScannedExpired || activeAllExpired;
    const canQuickAddScannedBatch =
        Boolean(activeProduct) &&
        scanMatchesActive &&
        !activeScannedExpired &&
        isScannedBatchNew(activeProduct.id, lastParsedScan, activeBatches);
    const scannedExpDays = activeScannedExpired
        ? Math.abs(getExpiryStatus(lastParsedScan.expiry, settings.nearExpiryDays).days ?? 0)
        : 0;

    return (
        <div className="space-y-5 min-w-0">
            {/* Sleek Collapsible Simulate Scan Dock */}
            {simDockOpen && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 shadow-xs flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 me-1">{t.simDockTestLabel}</span>
                    <button
                        onClick={() => handleScan('(01)03400930000124(17)270930(10)AUG-26A(21)SN884210')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                    >
                        {t.simGs1Known}
                    </button>
                    <button
                        onClick={() => handleScan('(01)03400930000230(17)270125(10)DLP-25C(21)SN204912')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                    >
                        {t.simGs1NearExp}
                    </button>
                    <button
                        onClick={() => handleScan('(01)06130001000452(17)261115(10)VD3-24A(21)SN001122')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#FEF2F2] hover:bg-[#DC2626] text-[#DC2626] hover:text-white border border-[#FECACA] transition-colors"
                    >
                        {t.simGs1Expired}
                    </button>
                    <button
                        onClick={() => handleScan('6130005559991')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                    >
                        {t.simUnknown}
                    </button>
                    <button
                        onClick={() => handleScan('3401395376706')}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                    >
                        {t.simEanPara}
                    </button>
                    <button
                        onClick={() =>
                            handleScan(
                                JSON.stringify({
                                    code: 'QR-DERMA-77',
                                    name: 'Cicaplast Levres 7.5ml',
                                    price: 890,
                                    tags: ['Parapharmacy', 'Skincare'],
                                    brand: 'La Roche-Posay · Repair Balm',
                                    stock: 12,
                                })
                            )
                        }
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-[#ECFDF5] text-[#475569] hover:text-[#059669] border border-[#E2E8F0] hover:border-[#A7F3D0] transition-colors"
                    >
                        {t.simJsonQr}
                    </button>
                </div>
            )}

            {/* Unified Command / Scan Bar */}
            <div className="relative">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        const q = manualQuery.trim();
                        if (!q) return;
                        const parsed = parseScannedCode(q);
                        const isDirectScan =
                            Boolean(findProductByParsed?.(parsed)) ||
                            parsed.format === 'GS1 DataMatrix' ||
                            Boolean(parsed.prefill);
                        if (!isDirectScan && manualMatches.length > 0) {
                            handleScan(manualMatches[0].code);
                        } else {
                            handleScan(q);
                        }
                    }}
                    className="relative flex items-center"
                >
                    <Search className="w-5 h-5 text-slate-400 absolute start-4 pointer-events-none" />
                    <input
                        ref={searchInputRef}
                        type="text"
                        value={manualQuery}
                        onFocus={() => {
                            setInputFocused(true);
                            setShowDropdown(true);
                        }}
                        onBlur={() => {
                            setInputFocused(false);
                            setTimeout(() => setShowDropdown(false), 180);
                        }}
                        onChange={(e) => {
                            setManualQuery(e.target.value);
                            setShowDropdown(true);
                        }}
                        placeholder={t.searchPlaceholder}
                        className="w-full h-13 bg-white border border-[#E2E8F0] rounded-2xl ps-12 pe-28 text-sm font-medium text-[#0F172A] placeholder:text-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669] transition-all"
                    />
                    <button
                        type="submit"
                        className="absolute end-2 px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                        {t.scanBtn}
                    </button>
                </form>

                {/* Live Autocomplete Dropdown */}
                {showDropdown && manualMatches.length > 0 && (
                    <div className="absolute top-15 inset-x-0 bg-white border border-[#E2E8F0] rounded-2xl shadow-xl shadow-slate-900/10 z-30 divide-y divide-slate-100 overflow-hidden">
                        {manualMatches.map((m) => (
                            <button
                                key={m.id}
                                type="button"
                                onMouseDown={() => handleScan(m.code)}
                                className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 text-start transition-colors"
                            >
                                <div className="min-w-0 pe-3">
                                    <div className="font-semibold text-sm text-[#0F172A] truncate">{m.name}</div>
                                    <div className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                                        <span dir="ltr">{m.code}</span> · {m.brand}
                                    </div>
                                    {m.dci && (
                                        <div className="text-[11px] font-medium text-[#475569] truncate mt-0.5">
                                            DCI: {m.dci}
                                        </div>
                                    )}
                                </div>
                                <div className="font-bold text-sm tabular-nums text-[#059669] shrink-0">
                                    {formatPrice(getFinalPrice(m), settings.currency)}
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* HERO PRODUCT CARD OR ELEGANT IDLE STATE */}
            {activeProduct ? (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
                    {isBlockedExpired && (
                        <div className="bg-[#DC2626] text-white px-6 py-3.5 flex items-center gap-3">
                            <AlertTriangle className="w-5 h-5 shrink-0" />
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-black tracking-wide">{t.expiredBannerTitle}</span>
                                    {activeScannedExpired && lastParsedScan?.lot && (
                                        <span className="px-2 py-0.5 rounded bg-[#B91C1C] font-mono text-[11px] font-bold">
                                            {t.lot}: <span dir="ltr">{lastParsedScan.lot}</span>
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-[#FEF2F2] mt-0.5">
                                    {activeScannedExpired
                                        ? t.expiredBannerScannedSub
                                              .replace('{date}', lastParsedScan.expiry)
                                              .replace('{days}', String(scannedExpDays))
                                        : t.expiredBannerAllBatchesSub}
                                </p>
                            </div>
                        </div>
                    )}
                    <div className="grid grid-cols-1 lg:grid-cols-12">
                        {/* Left / Main Clinical Info (8 cols) */}
                        <div className="lg:col-span-8 p-6 lg:p-7 space-y-6 lg:border-e border-[#E2E8F0]">
                            {/* Header Badges & Name */}
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${getFormatBadgeStyle(lastParsedScan?.format || activeProduct.format)}`}>
                                        {lastParsedScan?.format || activeProduct.format}
                                    </span>
                                    <span dir="ltr" className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                        {activeProduct.code}
                                    </span>
                                    {activeProduct.dci && (
                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0]">
                                            DCI: {activeProduct.dci}
                                        </span>
                                    )}
                                    {activeAvailableStock === 0 ? (
                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                                            {t.outOfStockBadge}
                                        </span>
                                    ) : activeAvailableStock <= 5 ? (
                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white text-[#DC2626] border border-[#DC2626]">
                                            {t.lowStock}
                                        </span>
                                    ) : null}
                                </div>

                                <div>
                                    <h2 className="text-2xl lg:text-[28px] font-extrabold text-[#0F172A] tracking-tight leading-tight">
                                        {activeProduct.name}
                                    </h2>
                                    {activeProduct.brand && (
                                        <p className="text-sm font-medium text-[#475569] mt-1">{activeProduct.brand}</p>
                                    )}
                                </div>

                                {/* Interactive Tag Chips */}
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    {(activeProduct.tags || []).map((tag) => (
                                        <span
                                            key={tag}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${getTagStyle(tag)}`}
                                        >
                                            {tag}
                                            <button onClick={() => removeInlineTag(activeProduct.id, tag)} className="opacity-50 hover:opacity-100">
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    ))}
                                    {showInlineTag ? (
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                addInlineTag(activeProduct.id, inlineTagInput);
                                            }}
                                            className="inline-flex"
                                        >
                                            <input
                                                type="text"
                                                autoFocus
                                                value={inlineTagInput}
                                                onChange={(e) => setInlineTagInput(e.target.value)}
                                                onBlur={() => setShowInlineTag(false)}
                                                placeholder={t.tagNamePlaceholder}
                                                className="px-2.5 py-0.5 text-xs border border-[#059669] rounded-full w-28 focus:outline-none"
                                            />
                                        </form>
                                    ) : (
                                        <button
                                            onClick={() => setShowInlineTag(true)}
                                            className="px-2.5 py-1 rounded-full text-xs font-semibold border border-dashed border-slate-300 text-slate-500 hover:border-[#059669] hover:text-[#059669] transition-colors"
                                        >
                                            {t.addTag}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Scanned GS1 Live Telemetry Strip */}
                            {scanMatchesActive && (lastParsedScan.lot || lastParsedScan.expiry || lastParsedScan.serial) && (
                                <div className="rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                                    <span className="font-bold text-[#059669] uppercase tracking-wider flex items-center gap-1.5">
                                        <Layers className="w-3.5 h-3.5" /> {t.scannedBatch}
                                    </span>
                                    {lastParsedScan.lot && (
                                        <span className="font-mono text-slate-700">
                                            <span className="text-slate-400 font-sans">{t.lot}:</span> <strong dir="ltr">{lastParsedScan.lot}</strong>
                                        </span>
                                    )}
                                    {lastParsedScan.expiry && (
                                        <span className="inline-flex items-center gap-1.5 font-mono text-slate-700">
                                            <span className="text-slate-400 font-sans">{t.expiry}:</span> <strong dir="ltr">{lastParsedScan.expiry}</strong>
                                            {(() => {
                                                const info = getExpiryStatus(lastParsedScan.expiry, settings.nearExpiryDays);
                                                if (info.status === 'expired') {
                                                    return <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-sans font-bold">{t.expired}</span>;
                                                }
                                                if (info.status === 'near') {
                                                    return <span className="px-1.5 py-0.5 rounded bg-white text-[#DC2626] border border-[#DC2626] font-sans font-bold">{info.days} {t.daysLeft}</span>;
                                                }
                                                return <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] font-sans font-bold">{t.valid}</span>;
                                            })()}
                                        </span>
                                    )}
                                    {lastParsedScan.serial && (
                                        <span className="font-mono text-slate-600">
                                            <span className="text-slate-400 font-sans">{t.serial}:</span> <span dir="ltr">{lastParsedScan.serial}</span>
                                        </span>
                                    )}
                                    {canQuickAddScannedBatch && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setAddBatchModal({
                                                    product: activeProduct,
                                                    initialBatch: {
                                                        lot: lastParsedScan.lot || '',
                                                        expiry: lastParsedScan.expiry || '',
                                                        serial: lastParsedScan.serial || '',
                                                        qty: '1',
                                                    },
                                                })
                                            }
                                            className="ms-auto px-2.5 py-1 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold transition-colors"
                                        >
                                            {t.addScannedBatch}
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* FEFO Batch List with -1 / +1 */}
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</h3>
                                    <div className="flex items-center gap-2 text-xs">
                                        <span className="text-slate-500">{t.stock}:</span>
                                        {activeBatches.length > 0 ? (
                                            <span className="px-2.5 py-0.5 font-bold tabular-nums rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]">
                                                {activeAvailableStock}
                                            </span>
                                        ) : (
                                            <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-slate-50">
                                                <button onClick={() => adjustProductStock(activeProduct.id, -1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-200/70 rounded-s-lg">−</button>
                                                <span className={`px-2.5 py-0.5 font-bold tabular-nums border-x border-[#E2E8F0] ${activeAvailableStock === 0 ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-white text-[#0F172A]'}`}>{activeAvailableStock}</span>
                                                <button onClick={() => adjustProductStock(activeProduct.id, 1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-200/70 rounded-e-lg">+</button>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {activeAvailableStock === 0 ? (
                                    <div className="px-3.5 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-bold text-[#DC2626]">
                                        {t.outOfStockBadge}
                                    </div>
                                ) : activeBatches.length > 0 ? (
                                    <div className="space-y-2">
                                        {activeBatches.map((b) => {
                                            const exp = getExpiryStatus(b.expiry, settings.nearExpiryDays);
                                            return (
                                                <div key={b.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 border border-[#E2E8F0] text-xs">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <span dir="ltr" className="font-mono font-bold text-[#0F172A] bg-white px-2 py-0.5 rounded border border-slate-200">
                                                            {b.lot || t.noLotLabel}
                                                        </span>
                                                        <span dir="ltr" className="font-mono text-slate-600">{b.expiry || '—'}</span>
                                                        {exp.status === 'expired' && (
                                                            <span className="px-2 py-0.5 rounded-full bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-bold text-[11px]">
                                                                {t.expired}
                                                            </span>
                                                        )}
                                                        {exp.status === 'near' && (
                                                            <span className="px-2 py-0.5 rounded-full bg-white text-[#DC2626] border border-[#DC2626] font-bold text-[11px]">
                                                                {exp.days} {t.daysLeft}
                                                            </span>
                                                        )}
                                                        {exp.status === 'valid' && (
                                                            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] font-semibold text-[11px] border border-[#A7F3D0]">
                                                                {exp.days} {t.daysLeft}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-white shrink-0">
                                                        <button onClick={() => adjustBatchQty(b.id, -1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-100 rounded-s-lg">−</button>
                                                        <span className="px-2.5 py-0.5 font-bold tabular-nums border-x border-[#E2E8F0]">{b.qty}</span>
                                                        <button onClick={() => adjustBatchQty(b.id, 1)} className="px-2 py-0.5 font-bold text-slate-600 hover:bg-slate-100 rounded-e-lg">+</button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="text-xs text-slate-400 italic px-3.5 py-3 rounded-xl bg-slate-50/70 border border-dashed border-[#E2E8F0]">
                                        {t.noBatchesStored}
                                    </div>
                                )}
                            </div>

                            {/* Same-DCI Generics in Stock */}
                            {inStockGenerics.length > 0 && (
                                <div
                                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                                        activeAvailableStock === 0 || isBlockedExpired
                                            ? 'bg-[#ECFDF5] border-[#A7F3D0]'
                                            : 'bg-[#F8FAFC] border-[#E2E8F0]'
                                    }`}
                                >
                                    <div
                                        className={`text-[11px] font-bold uppercase tracking-wider ${
                                            activeAvailableStock === 0 || isBlockedExpired
                                                ? 'text-[#047857]'
                                                : 'text-[#475569]'
                                        }`}
                                    >
                                        {t.genericsInStock}
                                    </div>
                                    <div className="space-y-1.5">
                                        {inStockGenerics.slice(0, 5).map(({ product: alt, available }) => (
                                            <div
                                                key={alt.id}
                                                className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="font-bold text-[#0F172A] truncate">{alt.name}</div>
                                                    {alt.brand && (
                                                        <div className="text-[11px] text-[#475569] truncate">
                                                            {alt.brand}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <span className="font-extrabold tabular-nums text-[#0F172A]">
                                                        {formatPrice(getFinalPrice(alt), settings.currency)}
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] border border-[#E2E8F0] font-bold tabular-nums text-[10px] text-[#475569]">
                                                        {available} {t.pcsUnit}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => onSelectGeneric?.(alt)}
                                                        className="px-2.5 py-1 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold transition-colors"
                                                    >
                                                        {t.switchToGeneric}
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Notes */}
                            <div className="space-y-1.5">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.notes}</h3>
                                <p className="text-sm text-[#475569] bg-slate-50/70 border border-[#E2E8F0] rounded-xl px-4 py-3 leading-relaxed">
                                    {activeProduct.notes || <span className="text-slate-400 italic">{t.noNotes}</span>}
                                </p>
                            </div>
                        </div>

                        {/* Right Spotlight Column (4 cols) */}
                        <div className="lg:col-span-4 p-6 lg:p-7 bg-slate-50/60 flex flex-col justify-between gap-6">
                            {/* Giant Selling Price Card */}
                            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                        {t.sellingPrice}
                                    </span>
                                    {hasCustomOverride(activeProduct) ? (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                                            {t.customOverride}
                                        </span>
                                    ) : (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]">
                                            {activeProduct.source === 'manual' ? t.manualEntry : t.providerDefault}
                                        </span>
                                    )}
                                </div>

                                <div className="text-4xl xl:text-[44px] font-black tabular-nums tracking-tight text-[#0F172A] leading-none py-1">
                                    {formatPrice(getFinalPrice(activeProduct), settings.currency)}
                                </div>

                                {hasCustomOverride(activeProduct) && (
                                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                                        <span className="text-slate-400">{t.providerBase}</span>
                                        <span className="line-through font-semibold tabular-nums text-slate-400">
                                            {formatPrice(activeProduct.providerPrice, settings.currency)}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Quick Action Stack */}
                            <div className="space-y-2.5">
                                <button
                                    disabled={activeAvailableStock <= 0 || isBlockedExpired}
                                    onClick={() => addToBasket(activeProduct, { scannedExpired: activeScannedExpired })}
                                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                                        activeAvailableStock <= 0 || isBlockedExpired
                                            ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] cursor-not-allowed'
                                            : autoAddToBasket
                                              ? 'bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]'
                                              : 'bg-[#059669] hover:bg-[#047857] text-white shadow-xs'
                                    }`}
                                >
                                    {activeAvailableStock <= 0 ? (
                                        <>
                                            <AlertTriangle className="w-4 h-4 text-[#DC2626]" /> {t.outOfStock}
                                        </>
                                    ) : isBlockedExpired ? (
                                        <>
                                            <AlertTriangle className="w-4 h-4 text-[#DC2626]" /> {t.expiredDoNotDispense}
                                        </>
                                    ) : (
                                        <>
                                            <ShoppingBag className={`w-4 h-4 ${autoAddToBasket ? 'text-[#059669]' : 'text-white'}`} /> {t.addToBasket}
                                        </>
                                    )}
                                </button>
                                <button
                                    onClick={() => setEditModalProduct(activeProduct)}
                                    className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                                        autoAddToBasket
                                            ? 'bg-[#059669] hover:bg-[#047857] text-white shadow-xs'
                                            : 'bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]'
                                    }`}
                                >
                                    {isOwnerLocked ? <Lock className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />} {t.editProduct}
                                </button>
                                <button
                                    onClick={() => setAddBatchModal({ product: activeProduct, initialBatch: null })}
                                    className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-[#0F172A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                                >
                                    {isOwnerLocked ? <Lock className="w-4 h-4 text-[#DC2626]" /> : <Plus className="w-4 h-4 text-[#059669]" />} {t.addBatchBtn}
                                </button>
                                <button
                                    onClick={onClearActive}
                                    className="w-full py-2 px-4 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                                >
                                    <X className="w-3.5 h-3.5" /> {t.clearNext}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : (
                /* Elegant Counter-Ready Empty State + KPI Strip */
                <div className="space-y-5">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <button
                            type="button"
                            onClick={() => onJumpToInventoryFilter?.('all')}
                            className="bg-white border border-[#E2E8F0] hover:border-[#059669] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-2 text-start cursor-pointer transition-colors"
                        >
                            <div>
                                <div className="text-xs font-semibold text-slate-500">{t.totalProducts}</div>
                                <div className="text-2xl font-extrabold tabular-nums text-[#0F172A] mt-1">{stats.total}</div>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
                                <Package className="w-5 h-5" />
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => onJumpToInventoryFilter?.('near')}
                            className="bg-white border border-[#E2E8F0] hover:border-[#059669] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-2 text-start cursor-pointer transition-colors"
                        >
                            <div>
                                <div className="text-xs font-semibold text-slate-500">{t.expiringSoon.replace('{days}', String(settings?.nearExpiryDays ?? 90))}</div>
                                <div className="text-2xl font-extrabold tabular-nums text-[#DC2626] mt-1">{stats.expiringSoon}</div>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-white text-[#DC2626] border border-[#DC2626] flex items-center justify-center shrink-0">
                                <Calendar className="w-5 h-5" />
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => onJumpToInventoryFilter?.('expired')}
                            className="bg-white border border-[#E2E8F0] hover:border-[#DC2626] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-2 text-start cursor-pointer transition-colors"
                        >
                            <div>
                                <div className="text-xs font-semibold text-slate-500">{t.expired}</div>
                                <div className="text-2xl font-extrabold tabular-nums text-[#DC2626] mt-1">{stats.expiredCount}</div>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
                                <AlertTriangle className="w-5 h-5" />
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => onJumpToInventoryFilter?.('low')}
                            className="bg-white border border-[#E2E8F0] hover:border-[#DC2626] rounded-2xl p-4 shadow-xs flex items-center justify-between gap-2 text-start cursor-pointer transition-colors"
                        >
                            <div>
                                <div className="text-xs font-semibold text-slate-500">{t.lowStockKpi}</div>
                                <div className="text-2xl font-extrabold tabular-nums text-[#DC2626] mt-1">{stats.lowStock}</div>
                            </div>
                            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
                                <Box className="w-5 h-5" />
                            </div>
                        </button>
                    </div>

                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center shadow-xs">
                        <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center mx-auto mb-4">
                            <ScanBarcode className="w-7 h-7" />
                        </div>
                        <h2 className="text-lg font-bold text-[#0F172A]">{t.emptyScanTitle}</h2>
                        <p className="text-sm text-[#475569] max-w-md mx-auto mt-1.5 leading-relaxed">{t.emptyScanDesc}</p>
                    </div>
                </div>
            )}

            {/* Recent Scans Strip (up to 6 most recent entries) */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> {t.recentScans}
                </div>
                {visibleHistory.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {visibleHistory.map((h) => {
                            const isSale = h.format === 'Sale' || !h.productId;
                            return isSale ? (
                                <div
                                    key={h.id}
                                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-start"
                                >
                                    <div className="min-w-0 pe-2">
                                        <div className="text-xs font-bold text-[#0F172A] truncate">{h.name}</div>
                                        <div className="text-[11px] text-[#059669] font-mono mt-0.5">
                                            {h.format} · <span dir="ltr">{h.timestamp}</span>
                                        </div>
                                    </div>
                                    <div className="text-xs font-extrabold tabular-nums text-[#059669] shrink-0">
                                        {formatPrice(h.price, settings.currency)}
                                    </div>
                                </div>
                            ) : (
                                <button
                                    key={h.id}
                                    onClick={() => onSelectHistoryItem(h.productId, parseScannedCode(h.code))}
                                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] hover:bg-[#ECFDF5] border border-[#E2E8F0] hover:border-[#A7F3D0] text-start transition-all"
                                >
                                    <div className="min-w-0 pe-2">
                                        <div className="text-xs font-bold text-[#0F172A] truncate">{h.name}</div>
                                        <div className="text-[11px] text-[#475569] font-mono mt-0.5">
                                            {h.format} · <span dir="ltr">{h.timestamp}</span>
                                        </div>
                                    </div>
                                    <div className="text-xs font-extrabold tabular-nums text-[#059669] shrink-0">
                                        {formatPrice(h.price, settings.currency)}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <p className="text-xs text-[#94A3B8] italic">{t.noRecentScans}</p>
                )}
            </div>

            {/* Compact Today's Cash Summary Strip */}
            {todaySummary && (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                                {t.todaySalesTitle}
                            </span>
                            <span dir="ltr" className="px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#E2E8F0] font-mono text-[10px] font-semibold text-[#475569]">
                                {todaySummary.date}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                            <span className="text-[#475569]">
                                {t.todayRevenue}:{' '}
                                <strong className="text-[#059669] font-extrabold">
                                    {formatPrice(todaySummary.totalRevenue || 0, settings.currency)}
                                </strong>
                            </span>
                            <span className="text-[#475569]">
                                {t.todaySalesCount}:{' '}
                                <strong className="text-[#0F172A] font-bold">{todaySummary.saleCount || 0}</strong>
                            </span>
                            <span className="text-[#475569]">
                                {t.todayUnitsSold}:{' '}
                                <strong className="text-[#0F172A] font-bold">{todaySummary.totalUnits || 0}</strong>
                            </span>
                            <button
                                type="button"
                                onClick={onToggleDailyLog}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#E2E8F0] text-[11px] font-semibold text-[#0F172A] transition-colors"
                            >
                                <span>{dailyLogOpen ? t.hideDailyLog : t.showDailyLog}</span>
                                {dailyLogOpen ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                )}
                            </button>
                        </div>
                    </div>

                    {dailyLogOpen && (
                        <div className="mt-3 pt-2 border-t border-[#E2E8F0]">
                            {Array.isArray(todaySummary.sales) && todaySummary.sales.length > 0 ? (
                                <div className="max-h-60 overflow-y-auto divide-y divide-[#E2E8F0]">
                                    {todaySummary.sales.map((sale) => {
                                        const timeStr = sale.createdAt
                                            ? new Date(sale.createdAt).toLocaleTimeString([], {
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                              })
                                            : '';
                                        const itemsText = (sale.items || [])
                                            .map((it) => `${it.qty}× ${it.name}`)
                                            .join(', ');
                                        return (
                                            <div
                                                key={sale.id}
                                                className="py-2 flex items-start justify-between gap-3 text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span dir="ltr" className="font-mono font-bold text-[#0F172A] shrink-0">
                                                            {timeStr}
                                                        </span>
                                                        <span className="text-[#475569] truncate">{itemsText}</span>
                                                    </div>
                                                    {sale.cashGiven !== null && sale.cashGiven !== undefined && (
                                                        <div className="text-[11px] text-[#94A3B8] tabular-nums mt-0.5">
                                                            {t.cashReceivedShort}:{' '}
                                                            {formatPrice(sale.cashGiven, settings.currency)} ·{' '}
                                                            {t.changeShort}:{' '}
                                                            {formatPrice(sale.changeDue || 0, settings.currency)}
                                                        </div>
                                                    )}
                                                </div>
                                                <span className="font-extrabold tabular-nums text-[#0F172A] shrink-0">
                                                    {formatPrice(sale.total || 0, settings.currency)}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="text-xs text-[#94A3B8] italic py-1">{t.noSalesToday}</p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
