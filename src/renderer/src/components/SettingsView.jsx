import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Lock, RotateCcw, ShieldCheck, Trash2, Unlock, Upload } from 'lucide-react';

export default function SettingsView({
    t,
    settings,
    setSettings,
    ownerAuth,
    isOwnerLocked = false,
    onRequestUnlock,
    onLockNow,
    onSetOwnerPin,
    onDisableOwnerPin,
    onSetAutoLockMinutes,
    backupDir,
    backupBusy,
    handleBackupNow,
    onOpenBackupDir,
    handleRestoreBackup,
    exportFullBackup,
    exportInventoryCsv,
    onRestoreJson,
    onRequestResetDemo,
    onRequestClearAll,
    showToast,
}) {
    const [newPin, setNewPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [currentPin, setCurrentPin] = useState('');
    const [removePin, setRemovePin] = useState('');
    const [pinMode, setPinMode] = useState('none'); // 'none' | 'change' | 'remove'
    const [pinError, setPinError] = useState('');
    const [pinBusy, setPinBusy] = useState(false);
    const [nearExpiryDraft, setNearExpiryDraft] = useState(() => String(settings.nearExpiryDays ?? 90));

    useEffect(() => {
        setNearExpiryDraft(String(settings.nearExpiryDays ?? 90));
    }, [settings.nearExpiryDays]);

    const commitNearExpiryDraft = () => {
        const trimmed = nearExpiryDraft.trim();
        const num = Number(trimmed);
        if (trimmed !== '' && Number.isFinite(num) && num >= 1) {
            const clamped = Math.min(365, Math.max(1, Math.floor(num)));
            setNearExpiryDraft(String(clamped));
            setSettings((s) => ({ ...s, nearExpiryDays: clamped }));
        } else {
            setNearExpiryDraft(String(settings.nearExpiryDays ?? 90));
        }
    };

    const resolvePinError = (res) => {
        if (res?.errorCode === 'PIN_LOCKED_OUT') {
            return t.pinLockoutError.replace('{sec}', String(res.retryAfterSec ?? 30));
        }
        if (res?.errorCode === 'INVALID_PIN_FORMAT') return t.pinFormatError;
        if (res?.errorCode === 'INVALID_PIN') return t.pinWrongError;
        return res?.message || t.pinWrongError;
    };

    const handleSetInitialPin = async (e) => {
        e.preventDefault();
        if (pinBusy) return;
        setPinError('');
        if (!/^\d{4,6}$/.test(newPin.trim())) {
            setPinError(t.pinFormatError);
            return;
        }
        if (newPin.trim() !== confirmPin.trim()) {
            setPinError(t.pinMismatchError);
            return;
        }
        setPinBusy(true);
        try {
            const res = await onSetOwnerPin({ newPin: newPin.trim() });
            if (!res?.ok) {
                setPinError(resolvePinError(res));
                return;
            }
            setNewPin('');
            setConfirmPin('');
        } finally {
            setPinBusy(false);
        }
    };

    const handleChangePin = async (e) => {
        e.preventDefault();
        if (pinBusy) return;
        setPinError('');
        if (!/^\d{4,6}$/.test(newPin.trim())) {
            setPinError(t.pinFormatError);
            return;
        }
        if (newPin.trim() !== confirmPin.trim()) {
            setPinError(t.pinMismatchError);
            return;
        }
        setPinBusy(true);
        try {
            const res = await onSetOwnerPin({ currentPin: currentPin.trim(), newPin: newPin.trim() });
            if (!res?.ok) {
                setPinError(resolvePinError(res));
                return;
            }
            setCurrentPin('');
            setNewPin('');
            setConfirmPin('');
            setPinMode('none');
        } finally {
            setPinBusy(false);
        }
    };

    const handleRemovePin = async (e) => {
        e.preventDefault();
        if (pinBusy) return;
        setPinError('');
        setPinBusy(true);
        try {
            const res = await onDisableOwnerPin(removePin.trim());
            if (!res?.ok) {
                setPinError(resolvePinError(res));
                return;
            }
            setRemovePin('');
            setPinMode('none');
        } finally {
            setPinBusy(false);
        }
    };

    return (
        <div className="space-y-5 max-w-3xl">
            {/* Owner Security (Anti-Theft PIN) */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            isOwnerLocked
                                ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                                : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                        }`}>
                            {isOwnerLocked ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                        </div>
                        <h2 className="text-base font-bold text-[#0F172A]">{t.ownerSecurityTitle}</h2>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        !ownerAuth?.hasPin
                            ? 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]'
                            : isOwnerLocked
                              ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                              : 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                    }`}>
                        {!ownerAuth?.hasPin
                            ? t.ownerNoPinBadge
                            : isOwnerLocked
                              ? t.ownerLockedBadge
                              : t.ownerUnlockedBadge}
                    </span>
                </div>

                {!ownerAuth?.hasPin ? (
                    <div className="space-y-4">
                        <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#047857] leading-relaxed">
                            {t.ownerNoPinBanner}
                        </div>
                        <form onSubmit={handleSetInitialPin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">{t.newPinLabel}</label>
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={newPin}
                                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                                    placeholder={t.ownerPinPlaceholder}
                                    className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-mono tracking-widest focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1">{t.confirmPinLabel}</label>
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={confirmPin}
                                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                                    placeholder={t.ownerPinPlaceholder}
                                    className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-mono tracking-widest focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={pinBusy}
                                className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                            >
                                <Lock className="w-3.5 h-3.5" /> {t.setOwnerPinBtn}
                            </button>
                        </form>
                        {pinError && (
                            <p className="text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">{pinError}</p>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        <p className="text-xs text-[#475569] leading-relaxed">{t.ownerPinActiveDesc}</p>

                        {isOwnerLocked ? (
                            <button
                                type="button"
                                onClick={onRequestUnlock}
                                className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
                            >
                                <Unlock className="w-4 h-4" /> {t.ownerUnlockBtn}
                            </button>
                        ) : (
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                                    <div className="flex items-center gap-2.5">
                                        <label className="text-xs font-semibold text-[#0F172A]">{t.autoLockLabel}</label>
                                        <select
                                            value={String(ownerAuth.autoLockMinutes ?? 10)}
                                            onChange={(e) => onSetAutoLockMinutes(Number(e.target.value))}
                                            className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#059669]"
                                        >
                                            {[5, 10, 15, 30].map((m) => (
                                                <option key={m} value={String(m)}>
                                                    {t.autoLockMinutesOpt.replace('{min}', String(m))}
                                                </option>
                                            ))}
                                            <option value="0">{t.autoLockManual}</option>
                                        </select>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={onLockNow}
                                        className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                                    >
                                        <Lock className="w-3.5 h-3.5" /> {t.ownerLockNow}
                                    </button>
                                </div>

                                <div className="flex flex-wrap gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPinError('');
                                            setPinMode(pinMode === 'change' ? 'none' : 'change');
                                        }}
                                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] text-xs font-bold transition-colors"
                                    >
                                        {t.changeOwnerPinBtn}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPinError('');
                                            setPinMode(pinMode === 'remove' ? 'none' : 'remove');
                                        }}
                                        className="px-3.5 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:border-[#DC2626] hover:text-[#B91C1C] text-xs font-bold transition-colors"
                                    >
                                        {t.removeOwnerPinBtn}
                                    </button>
                                </div>

                                {pinMode === 'change' && (
                                    <form onSubmit={handleChangePin} className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.currentPinLabel}</label>
                                            <input
                                                type="password"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={currentPin}
                                                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                                                className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm font-mono tracking-widest focus:outline-none focus:border-[#059669]"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.newPinLabel}</label>
                                            <input
                                                type="password"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={newPin}
                                                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                                                className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm font-mono tracking-widest focus:outline-none focus:border-[#059669]"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.confirmPinLabel}</label>
                                            <input
                                                type="password"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={confirmPin}
                                                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                                                className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-sm font-mono tracking-widest focus:outline-none focus:border-[#059669]"
                                            />
                                        </div>
                                        <div className="sm:col-span-3 flex justify-end gap-2">
                                            <button type="button" onClick={() => setPinMode('none')} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70">
                                                {t.cancel}
                                            </button>
                                            <button type="submit" disabled={pinBusy} className="px-4 py-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold">
                                                {t.changeOwnerPinBtn}
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {pinMode === 'remove' && (
                                    <form onSubmit={handleRemovePin} className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-wrap items-end gap-3">
                                        <div className="flex-1 min-w-[160px]">
                                            <label className="block text-xs font-semibold text-[#DC2626] mb-1">{t.currentPinLabel}</label>
                                            <input
                                                type="password"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={removePin}
                                                onChange={(e) => setRemovePin(e.target.value.replace(/\D/g, ''))}
                                                placeholder={t.ownerPinPlaceholder}
                                                className="w-full h-9 px-3 rounded-lg border border-[#FECACA] bg-white text-sm font-mono tracking-widest focus:outline-none focus:border-[#DC2626]"
                                            />
                                        </div>
                                        <button type="button" onClick={() => setPinMode('none')} className="px-3 py-2 rounded-lg text-xs font-semibold text-[#475569] hover:bg-white">
                                            {t.cancel}
                                        </button>
                                        <button type="submit" disabled={pinBusy} className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-white text-xs font-bold">
                                            {t.removeOwnerPinBtn}
                                        </button>
                                    </form>
                                )}

                                {pinError && (
                                    <p className="text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">{pinError}</p>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#0F172A]">{t.settingsTitle}</h2>
                    {isOwnerLocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]">
                            <Lock className="w-3 h-3" /> {t.ownerLockedBadge}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">{t.currency}</label>
                        <select
                            disabled={isOwnerLocked}
                            value={settings.currency}
                            onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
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
                            disabled={isOwnerLocked}
                            min={1}
                            max={365}
                            value={nearExpiryDraft}
                            onChange={(e) => setNearExpiryDraft(e.target.value)}
                            onBlur={commitNearExpiryDraft}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitNearExpiryDraft();
                                }
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] bg-slate-50 text-sm font-semibold tabular-nums disabled:opacity-50 disabled:cursor-not-allowed"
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
                        disabled={isOwnerLocked}
                        min={20}
                        max={150}
                        step={5}
                        value={settings.maxDelayMs}
                        onChange={(e) => setSettings((s) => ({ ...s, maxDelayMs: Number(e.target.value) }))}
                        className="w-full accent-[#059669] disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                </div>

                <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                    <div>
                        <div className="text-sm font-bold text-[#0F172A]">{t.azertyLabel}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{t.azertyHint}</div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={settings.azertyFix}
                        disabled={isOwnerLocked}
                        onClick={() => setSettings((s) => ({ ...s, azertyFix: !s.azertyFix }))}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 flex items-center disabled:opacity-50 disabled:cursor-not-allowed ${settings.azertyFix ? 'bg-[#059669]' : 'bg-slate-300'}`}
                    >
                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.azertyFix ? 'ltr:translate-x-5 rtl:-translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-[#E2E8F0]">
                    <div className="text-sm font-bold text-[#0F172A]">{t.audioLabel}</div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={settings.audioEnabled}
                        onClick={() => setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 flex items-center ${settings.audioEnabled ? 'bg-[#059669]' : 'bg-slate-300'}`}
                    >
                        <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${settings.audioEnabled ? 'ltr:translate-x-5 rtl:-translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4">
                <h2 className="text-base font-bold text-[#0F172A]">{t.dataPortability}</h2>
                <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-600">
                            <span className="font-semibold text-[#0F172A]">{t.backupFolderLabel}</span>{' '}
                            {backupDir && <span dir="ltr" className="font-mono text-[11px] text-slate-500 break-all inline-block">{backupDir}</span>}
                        </div>
                        {backupDir && (
                            <button
                                type="button"
                                onClick={() => onOpenBackupDir?.()}
                                className="text-[11px] font-bold text-[#059669] hover:underline inline-flex items-center gap-1"
                            >
                                {isOwnerLocked && <Lock className="w-3 h-3 text-[#DC2626]" />}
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
                            {isOwnerLocked ? <Lock className="w-3.5 h-3.5" /> : <ShieldCheck className="w-4 h-4" />} {t.backupNow}
                        </button>
                        <button
                            disabled={backupBusy}
                            onClick={handleRestoreBackup}
                            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 transition-colors"
                        >
                            {isOwnerLocked ? <Lock className="w-3.5 h-3.5 text-[#DC2626]" /> : <RotateCcw className="w-4 h-4" />} {t.restoreBackup}
                        </button>
                    </div>
                </div>
                <div className="flex flex-wrap gap-3">
                    <button onClick={exportFullBackup} className="px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs">
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5" /> : <Download className="w-4 h-4" />} {t.exportBackup}
                    </button>
                    <label
                        onClick={(e) => {
                            if (isOwnerLocked) {
                                e.preventDefault();
                                onRequestUnlock();
                            }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5 text-[#DC2626]" /> : <Upload className="w-4 h-4" />} {t.importBackup}
                        <input
                            type="file"
                            accept=".json"
                            className="hidden"
                            onClick={(e) => {
                                if (isOwnerLocked) {
                                    e.preventDefault();
                                    onRequestUnlock();
                                }
                            }}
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
                                        showToast(t.errInvalidJsonBackup, 'error');
                                    }
                                };
                                reader.readAsText(file);
                            }}
                        />
                    </label>
                    <button onClick={exportInventoryCsv} className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-bold inline-flex items-center gap-2">
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5 text-[#DC2626]" /> : <FileSpreadsheet className="w-4 h-4" />} {t.exportCsv}
                    </button>
                </div>

                <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap gap-3">
                    <button
                        onClick={onRequestResetDemo}
                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                    >
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />} {t.resetDemo}
                    </button>
                    <button
                        onClick={onRequestClearAll}
                        className="px-4 py-2 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#DC2626] hover:text-[#B91C1C] transition-colors"
                    >
                        {isOwnerLocked ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />} {t.clearAll}
                    </button>
                </div>
            </div>
        </div>
    );
}
