import React from 'react';
import { ArrowRight, CheckCircle2, Download, FileSpreadsheet, Lock, Trash2, Unlock, Upload } from 'lucide-react';
import { SAMPLE_WHOLESALER_CSV } from '../i18n.js';
import { downloadFile } from '../utils/helpers.js';

export default function ImportView({
    t,
    csvRawName,
    csvData,
    isDraggingImport,
    setIsDraggingImport,
    colMapping,
    setColMapping,
    providerMappings,
    setProviderMappings,
    supplierProfileName,
    setSupplierProfileName,
    selectedProfileId = '',
    setSelectedProfileId,
    onDeleteProfile,
    updateExistingNames,
    setUpdateExistingNames,
    addStockOnImport,
    setAddStockOnImport,
    dryRunSummary,
    loadCsvText,
    handleImportFile,
    handleSheetChange,
    executeCsvImport,
    showToast,
    isOwnerLocked = false,
    onRequestUnlock,
}) {
    if (isOwnerLocked) {
        return (
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center shadow-xs max-w-xl mx-auto space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center mx-auto">
                    <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-[#0F172A]">{t.importLockedTitle}</h2>
                    <p className="text-sm text-[#475569] leading-relaxed">{t.importLockedDesc}</p>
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

    const hasDryRun = Boolean(dryRunSummary);

    return (
        <div className="space-y-5">
            {/* Step Indicator */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 sm:gap-4 text-xs font-bold">
                    <span className="px-3 py-1 rounded-full bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">{t.step1}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                    <span className={`px-3 py-1 rounded-full border ${csvData ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>{t.step2}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                    <span className={`px-3 py-1 rounded-full border ${hasDryRun ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]' : 'bg-slate-50 text-slate-400 border-slate-200'}`}>{t.step3}</span>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => loadCsvText(SAMPLE_WHOLESALER_CSV, 'wholesaler-alpha-demo.csv')}
                        className="px-3 py-1.5 rounded-lg bg-[#ECFDF5] hover:bg-[#ECFDF5] text-[#059669] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> {t.loadSampleCsv}
                    </button>
                    <button
                        onClick={() => downloadFile('\uFEFF' + SAMPLE_WHOLESALER_CSV, 'sample-wholesaler.csv', 'text/csv;charset=utf-8;')}
                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                        <Download className="w-3.5 h-3.5" /> {t.downloadSampleCsv}
                    </button>
                </div>
            </div>

            {/* Upload Dropzone */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
                <h2 className="text-base font-bold text-[#0F172A]">{t.importTitle}</h2>
                <p className="text-xs text-[#475569] mt-1">{t.importSub}</p>
                <label
                    onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingImport(true);
                    }}
                    onDragLeave={() => setIsDraggingImport(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingImport(false);
                        const file = e.dataTransfer?.files?.[0];
                        if (file) handleImportFile(file);
                    }}
                    className={`mt-4 flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-8 cursor-pointer transition-colors ${
                        isDraggingImport
                            ? 'border-[#059669] bg-[#ECFDF5]'
                            : 'border-[#94A3B8] hover:border-[#059669] bg-[#F1F5F9]'
                    }`}
                >
                    <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center mb-2.5">
                        <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-semibold text-[#0F172A]">{csvRawName || t.dropCsv}</span>
                    <span className="text-xs text-[#475569] mt-1">{t.importFileTypes}</span>
                    <input
                        type="file"
                        accept=".xlsx,.xls,.csv,.tsv,.txt"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleImportFile(file);
                            e.target.value = '';
                        }}
                    />
                </label>
            </div>

            {csvData && (
                <>
                    {/* Live 5-Row Preview */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                            <h3 className="text-sm font-bold text-[#0F172A]">{t.previewRows}</h3>
                            <div className="flex flex-wrap items-center gap-3">
                                {csvData.sheetNames && csvData.sheetNames.length > 1 && (
                                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#475569]">
                                        <span>{t.sheetLabel}:</span>
                                        <select
                                            value={csvData.activeSheet}
                                            onChange={(e) => handleSheetChange(e.target.value)}
                                            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                                        >
                                            {csvData.sheetNames.map((sn) => (
                                                <option key={sn} value={sn}>{sn}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                <span className="text-xs font-mono text-[#475569]">
                                    {t.importRowCount.replace('{count}', String(csvData.rows.length))} · {csvData.delimiter ? t.importDelimiter.replace('{delim}', csvData.delimiter === '\t' ? 'TAB' : csvData.delimiter) : csvData.activeSheet || 'Excel'}
                                </span>
                            </div>
                        </div>
                        <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
                            <table className="w-full text-xs text-start">
                                <thead className="bg-slate-50 border-b border-[#E2E8F0]">
                                    <tr>
                                        {csvData.headers.map((h, i) => (
                                            <th key={i} className="px-3 py-2 font-bold text-slate-600 whitespace-nowrap">{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {csvData.rows.slice(0, 5).map((r, rIdx) => (
                                        <tr key={rIdx}>
                                            {csvData.headers.map((_, cIdx) => (
                                                <td key={cIdx} className="px-3 py-2 text-slate-700 whitespace-nowrap">{r[cIdx] || ''}</td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Column Mapper & Dry-Run */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h3 className="text-sm font-bold text-[#0F172A]">{t.mapColumns}</h3>
                            <div className="flex flex-wrap items-center gap-2">
                                {providerMappings.length > 0 && (
                                    <div className="flex items-center gap-1.5">
                                        <select
                                            value={selectedProfileId}
                                            onChange={(e) => {
                                                const nextId = e.target.value;
                                                setSelectedProfileId?.(nextId);
                                                const found = providerMappings.find((m) => m.id === nextId);
                                                if (found) {
                                                    setColMapping({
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
                                                        ...(found.mapping || {}),
                                                    });
                                                }
                                            }}
                                            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs bg-slate-50"
                                        >
                                            <option value="">{t.loadProfile}</option>
                                            {providerMappings.map((m) => (
                                                <option key={m.id} value={m.id}>{m.name}</option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            disabled={!selectedProfileId}
                                            onClick={() => onDeleteProfile?.(selectedProfileId)}
                                            title={t.deleteProfileBtn}
                                            aria-label={t.deleteProfileBtn}
                                            className="h-8 w-8 rounded-lg inline-flex items-center justify-center bg-white text-[#DC2626] border border-[#FECACA] hover:bg-[#FEF2F2] hover:border-[#DC2626] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                )}
                                <input
                                    type="text"
                                    value={supplierProfileName}
                                    onChange={(e) => setSupplierProfileName(e.target.value)}
                                    placeholder={t.supplierNamePlaceholder}
                                    className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] text-xs w-48"
                                />
                                <button
                                    onClick={() => {
                                        if (!supplierProfileName.trim()) return;
                                        setProviderMappings((prev) => [
                                            { id: `pm-${Date.now()}`, name: supplierProfileName.trim(), mapping: colMapping },
                                            ...prev,
                                        ]);
                                        setSupplierProfileName('');
                                        showToast(t.toastProfileSaved);
                                    }}
                                    className="h-8 px-3 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800"
                                >
                                    {t.saveProfile}
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {[
                                { key: 'code', label: t.codeGtin, req: true },
                                { key: 'name', label: t.productName, req: true },
                                { key: 'price', label: t.colProviderPrice, req: true },
                                { key: 'purchasePrice', label: t.purchasePriceLabel, req: false },
                                { key: 'dci', label: t.dciLabel, req: false },
                                { key: 'brand', label: t.brandForm, req: false },
                                { key: 'tags', label: t.colTags, req: false },
                                { key: 'lot', label: t.lot, req: false },
                                { key: 'expiry', label: t.expiry, req: false },
                                { key: 'stock', label: t.colStock, req: false },
                            ].map((f) => (
                                <div key={f.key}>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                                        {f.label}{' '}
                                        <span className={f.req ? 'text-[#DC2626]' : 'text-slate-400 font-normal'}>
                                            ({f.req ? t.required : t.optional})
                                        </span>
                                    </label>
                                    <select
                                        value={colMapping[f.key] ?? ''}
                                        onChange={(e) => setColMapping((prev) => ({ ...prev, [f.key]: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#059669]/25"
                                    >
                                        <option value="">{t.ignoreColumn}</option>
                                        {csvData.headers.map((h, i) => (
                                            <option key={i} value={String(i)}>{h}</option>
                                        ))}
                                    </select>
                                </div>
                            ))}
                        </div>

                        {/* Dry-Run Diff Card */}
                        <div className="bg-slate-50 border border-[#E2E8F0] rounded-2xl p-4 space-y-3.5">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">{t.dryRunTitle}</div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                    <div className="text-2xl font-extrabold tabular-nums text-[#059669]">{dryRunSummary?.newCount ?? 0}</div>
                                    <div className="text-[11px] text-slate-500 font-medium">{t.newToAdd}</div>
                                </div>
                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                    <div className="text-2xl font-extrabold tabular-nums text-[#0F172A]">{dryRunSummary?.updateCount ?? 0}</div>
                                    <div className="text-[11px] text-slate-500 font-medium">{t.pricesToUpdate}</div>
                                </div>
                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                    <div className="text-2xl font-extrabold tabular-nums text-[#059669]">{dryRunSummary?.customPreserved ?? 0}</div>
                                    <div className="text-[11px] text-slate-500 font-medium">{t.customPreserved}</div>
                                </div>
                                <div className="bg-white rounded-xl p-3 border border-[#E2E8F0]">
                                    <div className="text-2xl font-extrabold tabular-nums text-slate-400">{dryRunSummary?.invalidCount ?? 0}</div>
                                    <div className="text-[11px] text-slate-500 font-medium">{t.invalidRows}</div>
                                </div>
                            </div>
                            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={updateExistingNames}
                                    onChange={(e) => setUpdateExistingNames(e.target.checked)}
                                    className="rounded border-slate-300 text-[#059669]"
                                />
                                {t.updateNamesCheck}
                            </label>
                            <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={addStockOnImport}
                                    onChange={(e) => setAddStockOnImport(e.target.checked)}
                                    className="rounded border-[#E2E8F0] accent-[#059669]"
                                />
                                {t.addStockOnImportCheck}
                            </label>
                            <button
                                disabled={!hasDryRun}
                                onClick={executeCsvImport}
                                className="px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                            >
                                <CheckCircle2 className="w-4 h-4" /> {t.runImport}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
