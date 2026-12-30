import React from 'react';
import { Edit3, Lock, Plus, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { parseScannedCode } from '../utils/scanner.js';
import {
    formatPrice,
    getActiveProductBatches,
    getAvailableStock,
    getExpiryStatus,
    getFinalPrice,
    getFormatBadgeStyle,
    getTagStyle,
    hasCustomOverride,
} from '../utils/helpers.js';

export default function InventoryView({
    t,
    isRtl,
    settings,
    stats,
    batches,
    allTags,
    invSearch,
    setInvSearch,
    invTagFilter,
    setInvTagFilter,
    invStatusFilter,
    setInvStatusFilter,
    filteredInventory,
    onAddProduct,
    onOpenInCounter,
    onEditProduct,
    onDeleteProduct,
    isOwnerLocked = false,
}) {
    return (
        <div className="space-y-5">
            {/* KPI Strip (1-to-1 Interactive Status Filters) */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
                {[
                    { key: 'all', label: t.totalProducts, val: stats.total, color: 'text-[#0F172A]', activeTone: 'emerald' },
                    { key: 'custom', label: t.customPriced, val: stats.customPriced, color: 'text-[#059669]', activeTone: 'emerald' },
                    { key: 'near', label: t.expiringSoon.replace('{days}', String(settings?.nearExpiryDays ?? 90)), val: stats.expiringSoon, color: 'text-[#DC2626]', activeTone: 'emerald' },
                    { key: 'expired', label: t.expired, val: stats.expiredCount, color: 'text-[#DC2626]', activeTone: 'crimson' },
                    { key: 'low', label: t.lowStockKpi, val: stats.lowStock, color: 'text-[#DC2626]', activeTone: 'crimson' },
                ].map((kpi) => {
                    const isActive = invStatusFilter === kpi.key;
                    const activeClasses =
                        kpi.activeTone === 'crimson'
                            ? 'border-[#DC2626] ring-1 ring-[#DC2626]'
                            : 'border-[#059669] ring-1 ring-[#059669]';
                    const hoverClasses =
                        kpi.activeTone === 'crimson'
                            ? 'hover:border-[#DC2626]'
                            : 'hover:border-[#059669]';
                    return (
                        <button
                            key={kpi.key}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() =>
                                setInvStatusFilter(kpi.key === 'all' ? 'all' : isActive ? 'all' : kpi.key)
                            }
                            className={`bg-white border rounded-2xl p-4 shadow-xs text-start cursor-pointer transition-all ${
                                isActive ? activeClasses : `border-[#E2E8F0] ${hoverClasses}`
                            }`}
                        >
                            <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
                            <div className={`text-2xl font-extrabold tabular-nums mt-1 ${kpi.color}`}>{kpi.val}</div>
                        </button>
                    );
                })}
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3.5 shadow-xs flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute top-3 start-3.5 pointer-events-none" />
                    <input
                        type="text"
                        value={invSearch}
                        onChange={(e) => setInvSearch(e.target.value)}
                        placeholder={t.searchPlaceholder}
                        className="w-full h-10 bg-slate-50 border border-[#E2E8F0] rounded-xl ps-10 pe-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={invStatusFilter}
                        onChange={(e) => setInvStatusFilter(e.target.value)}
                        className="h-10 px-3 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs font-semibold text-slate-700 focus:outline-none"
                    >
                        <option value="all">{t.all}</option>
                        <option value="custom">{t.customPriceFilter}</option>
                        <option value="near">{t.nearExpiryFilter.replace('{days}', String(settings?.nearExpiryDays ?? 90))}</option>
                        <option value="expired">{t.expiredFilter}</option>
                        <option value="low">{t.lowStockFilter}</option>
                    </select>
                    <button
                        onClick={onAddProduct}
                        className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />} {t.addProduct}
                    </button>
                </div>
            </div>

            {/* Tag Filter Pills */}
            {allTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    <button
                        onClick={() => setInvTagFilter('')}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                            !invTagFilter ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-slate-600 border-[#E2E8F0] hover:border-slate-400'
                        }`}
                    >
                        {t.all}
                    </button>
                    {allTags.map((tag) => (
                        <button
                            key={tag}
                            onClick={() => setInvTagFilter(invTagFilter === tag ? '' : tag)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                                invTagFilter === tag
                                    ? 'bg-[#ECFDF5] text-[#059669] border-[#059669]'
                                    : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#059669] hover:text-[#059669]'
                            }`}
                        >
                            {tag}
                        </button>
                    ))}
                </div>
            )}

            {/* Spacious Data Table */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-start">
                        <thead className="bg-slate-50/80 border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <tr>
                                <th className="px-5 py-3.5">{t.colProduct}</th>
                                <th className="px-4 py-3.5">{t.colCode}</th>
                                <th className="px-4 py-3.5">{t.colTags}</th>
                                <th className="px-4 py-3.5 text-end">{t.colProviderPrice}</th>
                                <th className="px-4 py-3.5 text-end">{t.colFinalPrice}</th>
                                <th className="px-4 py-3.5 text-center">{t.colStock}</th>
                                <th className="px-4 py-3.5">{t.colExpiry}</th>
                                <th className="px-5 py-3.5 text-end">{t.colActions}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredInventory.map((p) => {
                                const activeB = getActiveProductBatches(p.id, batches);
                                const avail = getAvailableStock(p, batches);
                                const earliest = avail > 0 ? activeB.map((b) => b.expiry).filter(Boolean)[0] : '';
                                const exp = getExpiryStatus(earliest, settings.nearExpiryDays);
                                return (
                                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-5 py-3.5">
                                            <div className="font-semibold text-[#0F172A]">{p.name}</div>
                                            <div className="text-xs text-slate-500 truncate max-w-[260px]">{p.brand}</div>
                                            {p.dci && (
                                                <div className="text-[11px] font-medium text-[#475569] truncate max-w-[260px] mt-0.5">
                                                    DCI: {p.dci}
                                                </div>
                                            )}
                                            {avail > 0 && activeB.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5 mt-2">
                                                    {activeB.map((b) => {
                                                        const bExp = getExpiryStatus(b.expiry, settings.nearExpiryDays);
                                                        const pillStyle =
                                                            bExp.status === 'expired'
                                                                ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                                                                : bExp.status === 'near'
                                                                  ? 'bg-white text-[#DC2626] border-[#DC2626]'
                                                                  : 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]';
                                                        return (
                                                            <span
                                                                key={b.id}
                                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border ${pillStyle}`}
                                                            >
                                                                {b.lot && <span dir="ltr" className="font-bold">{b.lot}</span>}
                                                                {b.lot && b.expiry && <span>·</span>}
                                                                {b.expiry && <span>{t.expPrefix} <span dir="ltr">{b.expiry}</span></span>}
                                                                {(b.lot || b.expiry) && <span>·</span>}
                                                                <span className="font-bold tabular-nums">{b.qty} {t.pcsUnit}</span>
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div dir="ltr" className="font-mono text-xs text-slate-700 text-start">{p.code}</div>
                                            <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${getFormatBadgeStyle(p.format)}`}>
                                                {p.format}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-wrap gap-1 max-w-[180px]">
                                                {(p.tags || []).map((tag) => (
                                                    <span key={tag} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getTagStyle(tag)}`}>
                                                        {tag}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 text-end tabular-nums text-slate-400 text-xs">
                                            {formatPrice(p.providerPrice, settings.currency)}
                                        </td>
                                        <td className="px-4 py-3.5 text-end">
                                            <div className="font-bold tabular-nums text-[#0F172A]">
                                                {formatPrice(getFinalPrice(p), settings.currency)}
                                            </div>
                                            {hasCustomOverride(p) && (
                                                <span className="text-[10px] font-bold text-[#059669]">{t.customOverride}</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 text-center">
                                            {avail === 0 ? (
                                                <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                                                    {t.outOfStockBadge}
                                                </span>
                                            ) : (
                                                <span className="inline-block px-2 py-0.5 rounded-md text-xs font-bold tabular-nums bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]">
                                                    {avail}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 text-xs font-mono">
                                            {earliest ? (
                                                <div className="flex items-center gap-1.5 whitespace-nowrap">
                                                    <span dir="ltr" className="text-slate-700">{earliest}</span>
                                                    {exp.status === 'expired' && <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-sans font-bold text-[10px] whitespace-nowrap">{t.expired}</span>}
                                                    {exp.status === 'near' && <span className="px-1.5 py-0.5 rounded bg-white text-[#DC2626] border border-[#DC2626] font-sans font-bold text-[10px] whitespace-nowrap">{exp.days} {t.daysLeft}</span>}
                                                </div>
                                            ) : (
                                                <span className="text-slate-300">—</span>
                                            )}
                                        </td>
                                        <td className="px-5 py-3.5 text-end">
                                            <div className="inline-flex items-center gap-1">
                                                <button
                                                    onClick={() => onOpenInCounter(p.id, parseScannedCode(p.code))}
                                                    className="p-1.5 rounded-lg text-slate-400 hover:bg-[#ECFDF5] hover:text-[#059669] transition-colors"
                                                    title={t.openInCounterTitle}
                                                >
                                                    <ScanBarcode className="w-4 h-4" />
                                                </button>
                                                <button onClick={() => onEditProduct(p)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0F172A] transition-colors">
                                                    <Edit3 className="w-4 h-4" />
                                                </button>
                                                <button onClick={() => onDeleteProduct(p)} className="p-1.5 rounded-lg text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors">
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {filteredInventory.length === 0 && (
                                <tr>
                                    <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-400">
                                        {t.noProductsFound}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
