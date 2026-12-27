import React from 'react';
import { Download, FileSpreadsheet, RotateCcw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { getPharmaApi } from '../services/storage.js';

export default function SettingsView({
    t,
    settings,
    setSettings,
    backupDir,
    backupBusy,
    handleBackupNow,
    handleRestoreBackup,
    exportFullBackup,
    exportInventoryCsv,
    onRestoreJson,
    onRequestResetDemo,
    onRequestClearAll,
    showToast,
}) {
    return (
        <div className="space-y-5 max-w-3xl">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-5">
                <h2 className="text-base font-bold text-[#0F172A]">{t.settingsTitle}</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t.currency}</label>
                        <select
                            value={settings.currency}
                            onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold"
                        >
                            <option value="DA">DA</option>
                            <option value="DZD">DZD</option>
                            <option value="€">€</option>
                            <option value="$">$</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t.thresholdLabel}</label>
                        <input
                            type="number"
                            min={1}
                            max={365}
                            value={settings.nearExpiryDays}
                            onChange={(e) => setSettings((s) => ({ ...s, nearExpiryDays: Number(e.target.value) || 90 }))}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold tabular-nums"
                        />
                    </div>
                </div>

                <div>
                    <div className="flex justify-between items-center mb-1.5">
                        <label className="text-xs font-semibold text-slate-600">{t.maxDelayLabel}</label>
                        <span className="text-xs font-mono font-bold text-[#059669]">{settings.maxDelayMs} ms</span>
                    </div>
                    <input
                        type="range"
                        min={20}
                        max={150}
                        step={5}
                        value={settings.maxDelayMs}
                        onChange={(e) => setSettings((s) => ({ ...s, maxDelayMs: Number(e.target.value) }))}
                        className="w-full accent-[#059669]"
                    />
                </div>

                <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                    <div>
                        <div className="text-sm font-bold text-[#0F172A]">{t.azertyLabel}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{t.azertyHint}</div>
                    </div>
                    <button
                        onClick={() => setSettings((s) => ({ ...s, azertyFix: !s.azertyFix }))}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${settings.azertyFix ? 'bg-[#059669]' : 'bg-slate-300'}`}
                    >
                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.azertyFix ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                    <div className="text-sm font-bold text-[#0F172A]">{t.audioLabel}</div>
                    <button
                        onClick={() => setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${settings.audioEnabled ? 'bg-[#059669]' : 'bg-slate-300'}`}
                    >
                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.audioEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
                <h2 className="text-base font-bold text-[#0F172A]">{t.dataPortability}</h2>
                <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-600">
                            <span className="font-semibold text-[#0F172A]">{t.backupFolderLabel}</span>{' '}
                            {backupDir && <span className="font-mono text-[11px] text-slate-500 break-all">{backupDir}</span>}
                        </div>
                        {backupDir && (
                            <button
                                onClick={() => getPharmaApi().openBackupDir()}
                                className="text-[11px] font-bold text-[#059669] hover:underline"
                            >
                                {t.openBackupFolder}
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                        <button
                            disabled={backupBusy}
                            onClick={handleBackupNow}
                            className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                        >
                            <ShieldCheck className="w-4 h-4" /> {t.backupNow}
                        </button>
                        <button
                            disabled={backupBusy}
                            onClick={handleRestoreBackup}
                            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 transition-colors"
                        >
                            <RotateCcw className="w-4 h-4" /> {t.restoreBackup}
                        </button>
                    </div>
                </div>
                <div className="flex flex-wrap gap-3">
                    <button onClick={exportFullBackup} className="px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs">
                        <Download className="w-4 h-4" /> {t.exportBackup}
                    </button>
                    <label className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" /> {t.importBackup}
                        <input
                            type="file"
                            accept=".json"
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = async (ev) => {
                                    try {
                                        const data = JSON.parse(String(ev.target?.result || '{}'));
                                        await onRestoreJson(data);
                                    } catch {
                                        showToast('Invalid JSON backup', 'error');
                                    }
                                };
                                reader.readAsText(file);
                            }}
                        />
                    </label>
                    <button onClick={exportInventoryCsv} className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2">
                        <FileSpreadsheet className="w-4 h-4" /> {t.exportCsv}
                    </button>
                </div>

                <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap gap-3">
                    <button
                        onClick={onRequestResetDemo}
                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                    >
                        <RotateCcw className="w-3.5 h-3.5" /> {t.resetDemo}
                    </button>
                    <button
                        onClick={onRequestClearAll}
                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                    >
                        <Trash2 className="w-3.5 h-3.5" /> {t.clearAll}
                    </button>
                </div>
            </div>
        </div>
    );
}
