import React, { useMemo, useState } from 'react';
import {
    Archive,
    Database,
    Download,
    Lock,
    RefreshCw,
    Search,
    Unlock,
} from 'lucide-react';
import {
    buildReportCsv,
    downloadFile,
    formatBytes,
    formatPrice,
} from '../utils/helpers.js';

export default function ReportsView({
    t,
    currency,
    isOwnerLocked = false,
    onRequestUnlock,
    reportMonths,
    onChangeMonths,
    reportData,
    dbStats,
    reportLoading = false,
    pruneBusy = false,
    onRefresh,
    onRequestPrune,
    isClientMode = false,
}) {
    const [productFilter, setProductFilter] = useState('');

    const filteredProducts = useMemo(() => {
        const list = Array.isArray(reportData?.products) ? reportData.products : [];
        const q = productFilter.trim().toLowerCase();
        if (!q) return list;
        return list.filter(
            (p) =>
                String(p.name || '').toLowerCase().includes(q) ||
                String(p.code || '').toLowerCase().includes(q)
        );
    }, [reportData, productFilter]);

    if (isOwnerLocked) {
        return (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center shadow-xs max-w-xl mx-auto space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center mx-auto">
                    <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-[#0F172A]">{t.reportsLockedTitle}</h2>
                    <p className="text-sm text-[#475569] leading-relaxed">{t.reportsLockedDesc}</p>
                </div>
                <button
                    type="button"
                    onClick={onRequestUnlock}
                    className="px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                >
                    <Unlock className="w-4 h-4" /> {t.ownerUnlockBtn}
                </button>
            </div>
        );
    }

    const summary = reportData?.summary || {
        salesCount: 0,
        totalSalesUnits: 0,
        totalSalesRevenue: 0,
        purchasesCount: 0,
        totalPurchasesUnits: 0,
        totalPurchasesCost: 0,
        netBalance: 0,
    };
    const monthly = Array.isArray(reportData?.monthlyBreakdown) ? reportData.monthlyBreakdown : [];
    const archived = Array.isArray(reportData?.archivedMonths) ? reportData.archivedMonths : [];
    const prunableTotal =
        Number(dbStats?.prunable?.salesCount || 0) +
        Number(dbStats?.prunable?.purchasesCount || 0);
    const storedTotal =
        Number(dbStats?.counts?.sales || 0) +
        Number(dbStats?.counts?.stockPurchases || 0);
    const canExport = Boolean(reportData && Array.isArray(reportData.products) && reportData.products.length > 0);

    const handleExportCsv = () => {
        if (!canExport) return;
        const csv = buildReportCsv(reportData, currency);
        const filename = `pharmascan-report-${reportData.months}m-${reportData.endDate}.csv`;
        downloadFile(csv, filename, 'text/csv;charset=utf-8;');
    };

    const periodOptions = [
        { val: 3, label: t.period3m },
        { val: 6, label: t.period6m },
        { val: 12, label: t.period12m },
    ];

    return (
        <div className="space-y-5">
            {/* Header & Period Selector Bar */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <h2 className="text-base font-bold text-[#0F172A]">{t.reportsTitle}</h2>
                    {reportData?.startDate && reportData?.endDate && (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#F1F5F9] border border-[#E2E8F0] font-mono text-[11px] font-semibold text-[#475569]">
                            {reportData.startDate} → {reportData.endDate}
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl p-0.5">
                        {periodOptions.map((opt) => {
                            const active = reportMonths === opt.val;
                            return (
                                <button
                                    key={opt.val}
                                    type="button"
                                    onClick={() => onChangeMonths(opt.val)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                        active
                                            ? 'bg-[#059669] text-white shadow-xs'
                                            : 'text-[#475569] hover:text-[#0F172A]'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        disabled={reportLoading}
                        onClick={onRefresh}
                        className="h-9 px-3 rounded-xl bg-white hover:bg-[#F1F5F9] disabled:opacity-50 border border-[#E2E8F0] text-[#0F172A] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${reportLoading ? 'animate-spin' : ''}`} />
                        <span>{t.refreshStats}</span>
                    </button>

                    <button
                        type="button"
                        disabled={!canExport}
                        onClick={handleExportCsv}
                        className="h-9 px-3.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.exportReportCsv}</span>
                    </button>
                </div>
            </div>

            {/* 3 Global Financial KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                    <div className="text-xs font-semibold text-[#475569]">{t.kpiTotalSales}</div>
                    <div className="text-2xl font-black tabular-nums text-[#059669] mt-1.5">
                        {formatPrice(summary.totalSalesRevenue, currency)}
                    </div>
                    <div className="text-[11px] text-[#475569] tabular-nums mt-1">
                        {summary.salesCount} {t.todaySalesCount} · {summary.totalSalesUnits} {t.todayUnitsSold}
                    </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                    <div className="text-xs font-semibold text-[#475569]">{t.kpiTotalPurchases}</div>
                    <div className="text-2xl font-black tabular-nums text-[#0F172A] mt-1.5">
                        {formatPrice(summary.totalPurchasesCost, currency)}
                    </div>
                    <div className="text-[11px] text-[#475569] tabular-nums mt-1">
                        {summary.purchasesCount} {t.purchasesCountLabel} · {summary.totalPurchasesUnits} {t.todayUnitsSold}
                    </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                    <div className="text-xs font-semibold text-[#475569]">{t.kpiNetBalance}</div>
                    <div
                        className={`text-2xl font-black tabular-nums mt-1.5 ${
                            Number(summary.netBalance || 0) >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                    >
                        {formatPrice(summary.netBalance, currency)}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] mt-1 font-mono">
                        {t.monthsShort.replace('{count}', String(reportData ? reportData.months : reportMonths))}
                    </div>
                </div>
            </div>

            {/* Per-Product Bought / Sold / Price Table */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[#0F172A]">{t.productBreakdownTitle}</h3>
                    <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute top-2.5 start-3 pointer-events-none" />
                        <input
                            type="text"
                            value={productFilter}
                            onChange={(e) => setProductFilter(e.target.value)}
                            placeholder={t.filterProductsPlaceholder}
                            className="w-full h-8.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg ps-8 pe-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                        <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                            <tr>
                                <th className="px-5 py-3">{t.colProduct}</th>
                                <th className="px-3 py-3 text-end">{t.colQtyBought}</th>
                                <th className="px-3 py-3 text-end">{t.colAvgBuy}</th>
                                <th className="px-3 py-3 text-end">{t.colTotalBought}</th>
                                <th className="px-3 py-3 text-end">{t.colQtySold}</th>
                                <th className="px-3 py-3 text-end">{t.colAvgSell}</th>
                                <th className="px-3 py-3 text-end">{t.colTotalSold}</th>
                                <th className="px-5 py-3 text-end">{t.colNet}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                            {filteredProducts.map((p) => (
                                <tr key={p.key} className="hover:bg-[#F8FAFC] transition-colors">
                                    <td className="px-5 py-3">
                                        <div className="flex items-center gap-2">
                                            <span className="font-semibold text-[#0F172A]">{p.name}</span>
                                            {p.isDeleted && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                                                    {t.deletedProductTag}
                                                </span>
                                            )}
                                        </div>
                                        {p.code && (
                                            <div className="font-mono text-[11px] text-[#94A3B8] mt-0.5 text-start">{p.code}</div>
                                        )}
                                    </td>
                                    <td className="px-3 py-3 text-end tabular-nums text-[#0F172A]">{p.qtyBought}</td>
                                    <td className="px-3 py-3 text-end tabular-nums text-[#475569]">
                                        {formatPrice(p.avgBuyPrice, currency)}
                                    </td>
                                    <td className="px-3 py-3 text-end tabular-nums font-semibold text-[#0F172A]">
                                        {formatPrice(p.totalBought, currency)}
                                    </td>
                                    <td className="px-3 py-3 text-end tabular-nums text-[#0F172A]">{p.qtySold}</td>
                                    <td className="px-3 py-3 text-end tabular-nums text-[#475569]">
                                        {formatPrice(p.avgSellPrice, currency)}
                                    </td>
                                    <td className="px-3 py-3 text-end tabular-nums font-semibold text-[#059669]">
                                        {formatPrice(p.totalSold, currency)}
                                    </td>
                                    <td
                                        className={`px-5 py-3 text-end tabular-nums font-extrabold ${
                                            Number(p.net || 0) >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                                        }`}
                                    >
                                        {formatPrice(p.net, currency)}
                                    </td>
                                </tr>
                            ))}
                            {filteredProducts.length === 0 && (
                                <tr>
                                    <td colSpan={8} className="px-5 py-10 text-center text-xs text-[#94A3B8] italic">
                                        {t.noReportData}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Monthly Breakdown */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
                    <h3 className="text-sm font-bold text-[#0F172A]">{t.monthlyTrendTitle}</h3>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                        <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                            <tr>
                                <th className="px-5 py-2.5">{t.colMonth}</th>
                                <th className="px-4 py-2.5 text-end">{t.kpiTotalPurchases}</th>
                                <th className="px-4 py-2.5 text-end">{t.kpiTotalSales}</th>
                                <th className="px-5 py-2.5 text-end">{t.colNet}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                            {monthly.map((m) => (
                                <tr key={m.month} className="hover:bg-[#F8FAFC]">
                                    <td className="px-5 py-2.5 font-mono font-bold text-[#0F172A] text-start">{m.month}</td>
                                    <td className="px-4 py-2.5 text-end tabular-nums text-[#0F172A]">
                                        {formatPrice(m.purchasesTotal, currency)}
                                    </td>
                                    <td className="px-4 py-2.5 text-end tabular-nums font-semibold text-[#059669]">
                                        {formatPrice(m.salesTotal, currency)}
                                    </td>
                                    <td
                                        className={`px-5 py-2.5 text-end tabular-nums font-extrabold ${
                                            Number(m.net || 0) >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                                        }`}
                                    >
                                        {formatPrice(m.net, currency)}
                                    </td>
                                </tr>
                            ))}
                            {monthly.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="px-5 py-8 text-center text-xs text-[#94A3B8] italic">
                                        {t.noReportData}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Archived Older Months (> 13m) */}
            {archived.length > 0 && (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center gap-2">
                        <Archive className="w-4 h-4 text-[#475569]" />
                        <h3 className="text-sm font-bold text-[#0F172A]">{t.archivedMonthsTitle}</h3>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs text-start">
                            <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                                <tr>
                                    <th className="px-5 py-2.5">{t.colMonth}</th>
                                    <th className="px-4 py-2.5 text-end">{t.kpiTotalPurchases}</th>
                                    <th className="px-4 py-2.5 text-end">{t.kpiTotalSales}</th>
                                    <th className="px-5 py-2.5 text-end">{t.colNet}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0]">
                                {archived.map((m) => {
                                    const rawNet = Number(m.salesTotal || 0) - Number(m.purchasesTotal || 0);
                                    const net = Math.abs(rawNet) < 0.005 ? 0 : Math.round((rawNet + Number.EPSILON) * 100) / 100;
                                    return (
                                        <tr key={m.month} className="hover:bg-[#F8FAFC]">
                                            <td className="px-5 py-2.5 font-mono font-bold text-[#475569] text-start">{m.month}</td>
                                            <td className="px-4 py-2.5 text-end tabular-nums text-[#0F172A]">
                                                {formatPrice(m.purchasesTotal, currency)}
                                            </td>
                                            <td className="px-4 py-2.5 text-end tabular-nums text-[#059669] font-semibold">
                                                {formatPrice(m.salesTotal, currency)}
                                            </td>
                                            <td
                                                className={`px-5 py-2.5 text-end tabular-nums font-extrabold ${
                                                    net >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                                                }`}
                                            >
                                                {formatPrice(net, currency)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Database Health & Storage Cleanup Card */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                            <Database className="w-4 h-4" />
                        </div>
                        <h3 className="text-sm font-bold text-[#0F172A]">{t.dbMaintenanceTitle}</h3>
                    </div>
                    <button
                        type="button"
                        disabled={pruneBusy || isClientMode}
                        onClick={onRequestPrune}
                        className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                    >
                        <Archive className="w-3.5 h-3.5" />
                        <span>{t.archiveCompactBtn}</span>
                    </button>
                </div>

                {isClientMode && (
                    <p className="text-xs text-[#475569]">{t.lanHostOnlyNotice}</p>
                )}

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#475569] font-medium">{t.dbSizeLabel}</div>
                        <div className="text-base font-extrabold tabular-nums text-[#0F172A] mt-0.5">
                            {dbStats ? formatBytes(dbStats.totalSizeBytes) : '—'}
                        </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#475569] font-medium">{t.dbRecordsLabel}</div>
                        <div className="text-base font-extrabold tabular-nums text-[#0F172A] mt-0.5">
                            {dbStats ? storedTotal : '—'}
                        </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#475569] font-medium">{t.dbPrunableLabel}</div>
                        <div
                            className={`text-base font-extrabold tabular-nums mt-0.5 ${
                                prunableTotal > 0 ? 'text-[#DC2626]' : 'text-[#059669]'
                            }`}
                        >
                            {dbStats ? prunableTotal : '—'}
                        </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <div className="text-[#475569] font-medium">{t.dbLastPruneLabel}</div>
                        <div className="text-xs font-bold font-mono text-[#0F172A] mt-1.5 truncate">
                            {dbStats?.lastPruneAt
                                ? new Date(dbStats.lastPruneAt).toLocaleDateString('fr-FR')
                                : t.dbNeverPruned}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
