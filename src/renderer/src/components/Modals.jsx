import React, { useEffect, useRef, useState } from 'react';
import { Lock, Trash2, X } from 'lucide-react';

export function QuickAddModal({ parsed, currency, t, onClose, onSave }) {
    const pre = parsed?.prefill || {};
    const initialStock = Math.max(0, Math.floor(Number(pre.stock ?? 1) || 0));
    const [form, setForm] = useState({
        code: parsed?.lookupCode || '',
        name: pre.name || '',
        dci: pre.dci || '',
        purchasePrice: pre.purchasePrice !== undefined && pre.purchasePrice !== null ? String(pre.purchasePrice) : '',
        price: pre.price !== undefined && pre.price !== null ? String(pre.price) : '',
        brand: pre.brand || '',
        tags: pre.tags || '',
        stock: String(initialStock),
        notes: pre.notes || '',
    });
    const [localBatches, setLocalBatches] = useState(() =>
        parsed?.lot || parsed?.expiry
            ? [{ id: `b-${Date.now()}`, lot: parsed?.lot || '', expiry: parsed?.expiry || '', serial: parsed?.serial || '', qty: Math.max(1, initialStock) }]
            : []
    );
    const [saving, setSaving] = useState(false);
    const hasBatches = localBatches.length > 0;
    const computedTotalStock = hasBatches
        ? localBatches.reduce((sum, b) => sum + Math.max(0, Math.floor(Number(b.qty) || 0)), 0)
        : Math.max(0, Math.floor(Number(form.stock) || 0));
    const nameRef = useRef(null);
    useEffect(() => {
        setTimeout(() => nameRef.current?.focus(), 60);
    }, []);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape' && !saving) {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [saving, onClose]);

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (saving || !form.code.trim() || !form.name.trim() || form.price === '') return;
                    setSaving(true);
                    try {
                        await onSave(
                            { ...form, dci: (form.dci || '').trim(), stock: String(computedTotalStock) },
                            localBatches
                        );
                    } finally {
                        setSaving(false);
                    }
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="px-6 py-4 bg-slate-50 border-b border-[#E2E8F0] flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-sm text-[#0F172A]">{t.quickAddTitle}</h3>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F1F5F9] border border-[#E2E8F0] text-[#334155]">
                                {parsed?.format || 'Manual'}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{t.quickAddSub}</p>
                    </div>
                    <button type="button" disabled={saving} onClick={onClose} className="text-slate-400 hover:text-slate-700 disabled:opacity-40"><X className="w-5 h-5" /></button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.codeGtin} *</label>
                            <input type="text" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] font-mono text-sm bg-slate-50" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.productName} *</label>
                            <input ref={nameRef} type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t.productNamePlaceholder} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.dciLabel}</label>
                            <input type="text" value={form.dci} onChange={(e) => setForm({ ...form, dci: e.target.value })} placeholder={t.dciPlaceholder} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.sellingPrice} ({currency}) *</label>
                            <input type="number" step="0.01" min="0" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.purchasePriceLabel} ({currency})</label>
                            <input type="number" step="0.01" min="0" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} placeholder={t.purchasePriceFallbackHint} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums placeholder:text-xs placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.stock}</label>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                readOnly={hasBatches}
                                value={hasBatches ? String(computedTotalStock) : form.stock}
                                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                                className={`w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums ${hasBatches ? 'bg-[#F1F5F9] text-[#475569] font-bold cursor-not-allowed' : 'bg-white'}`}
                            />
                            {hasBatches && <p className="text-[11px] text-[#475569] mt-1">{t.autoCalcBatches}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.tagsComma}</label>
                            <input type="text" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder={t.tagsPlaceholder} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.brandForm}</label>
                            <input type="text" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder={t.brandPlaceholder} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.notes}</label>
                            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                    </div>

                    <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</span>
                            <button
                                type="button"
                                onClick={() => setLocalBatches((prev) => [...prev, { id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, lot: '', expiry: '', serial: '', qty: 1 }])}
                                className="text-xs font-bold text-[#059669] hover:underline"
                            >
                                + {t.addBatchBtn}
                            </button>
                        </div>
                        {localBatches.map((b, i) => (
                            <div key={b.id} className="grid grid-cols-12 gap-2 items-center">
                                <input type="text" placeholder={t.lot} value={b.lot} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, lot: e.target.value } : x)))} className="col-span-4 h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="date" value={b.expiry} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, expiry: e.target.value } : x)))} className="col-span-4 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="number" min={1} step={1} required placeholder={t.qtyLabel} value={b.qty} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, qty: e.target.value } : x)))} className="col-span-3 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-bold tabular-nums" />
                                <button type="button" onClick={() => setLocalBatches((prev) => prev.filter((_, idx) => idx !== i))} className="col-span-1 text-[#94A3B8] hover:text-[#DC2626] flex justify-center">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" disabled={saving} onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 disabled:opacity-40">{t.cancel}</button>
                    <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold shadow-xs">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}

export function AddBatchModal({ product, initialBatch = null, currency = 'DA', t, onClose, onSave }) {
    const [form, setForm] = useState({
        lot: initialBatch?.lot || '',
        expiry: initialBatch?.expiry || '',
        serial: initialBatch?.serial || '',
        qty: initialBatch?.qty !== undefined ? String(initialBatch.qty) : '10',
        unitCost: '',
    });
    const [saving, setSaving] = useState(false);
    const qtyRef = useRef(null);
    const hasPrefill = Boolean(initialBatch?.lot || initialBatch?.expiry);

    useEffect(() => {
        if (hasPrefill) {
            setTimeout(() => {
                qtyRef.current?.focus();
                qtyRef.current?.select();
            }, 60);
        }
    }, [hasPrefill]);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape' && !saving) {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [saving, onClose]);

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (saving) return;
                    const qtyNum = Math.floor(Number(form.qty) || 0);
                    if (qtyNum < 1) return;
                    if (!form.lot.trim() && !form.expiry.trim()) return;
                    setSaving(true);
                    try {
                        await onSave(product, { ...form, qty: String(qtyNum) });
                    } finally {
                        setSaving(false);
                    }
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-md w-full overflow-hidden"
            >
                <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                    <h3 className="font-bold text-sm text-[#0F172A]">{t.addBatchBtn} — {product.name}</h3>
                    <button type="button" disabled={saving} onClick={onClose} className="text-slate-400 hover:text-slate-700 disabled:opacity-40"><X className="w-5 h-5" /></button>
                </div>
                <div className="p-5 grid grid-cols-2 gap-3">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.lot}</label>
                        <input type="text" required={!form.expiry.trim()} value={form.lot} onChange={(e) => setForm({ ...form, lot: e.target.value })} placeholder="LOT-26A" className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.expiry}</label>
                        <input type="date" required={!form.lot.trim()} value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.initialStock}</label>
                        <input ref={qtyRef} type="number" min={1} step={1} required value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums" />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.serial}</label>
                        <input type="text" value={form.serial} onChange={(e) => setForm({ ...form, serial: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm font-mono" />
                    </div>
                    <div className="col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">{t.batchUnitCostLabel} ({currency})</label>
                        <input type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} placeholder={String(product.purchasePrice ?? product.providerPrice ?? 0)} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                    </div>
                </div>
                <div className="px-5 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" disabled={saving} onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 disabled:opacity-40">{t.cancel}</button>
                    <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}

export function EditProductModal({ product, batches, currency, t, onClose, onSave }) {
    const [form, setForm] = useState({
        ...product,
        dci: product.dci || '',
        tagsText: (product.tags || []).join(', '),
        purchasePriceInput: product.purchasePrice !== null && product.purchasePrice !== undefined ? String(product.purchasePrice) : '',
        customPriceInput: product.customPrice !== null && product.customPrice !== undefined ? String(product.customPrice) : '',
    });
    const [localBatches, setLocalBatches] = useState(batches);
    const [saving, setSaving] = useState(false);
    const hasBatches = localBatches.length > 0;
    const computedTotalStock = hasBatches
        ? localBatches.reduce((sum, b) => sum + Math.max(0, Math.floor(Number(b.qty) || 0)), 0)
        : Math.max(0, Math.floor(Number(form.stock) || 0));

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape' && !saving) {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [saving, onClose]);

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (saving) return;
                    const provNum = Number(form.providerPrice);
                    if (form.providerPrice === '' || !Number.isFinite(provNum) || provNum < 0) return;
                    const custTrim = form.customPriceInput.trim();
                    const custNum = custTrim === '' ? null : Number(custTrim);
                    if (custNum !== null && (!Number.isFinite(custNum) || custNum < 0)) return;
                    const purchTrim = form.purchasePriceInput.trim();
                    const purchNum = purchTrim === '' ? null : Number(purchTrim);
                    if (purchNum !== null && (!Number.isFinite(purchNum) || purchNum < 0)) return;
                    setSaving(true);
                    try {
                        await onSave(
                            {
                                ...product,
                                name: form.name.trim(),
                                dci: (form.dci || '').trim(),
                                brand: form.brand.trim(),
                                purchasePrice: purchNum,
                                providerPrice: provNum,
                                customPrice: custNum,
                                stock: computedTotalStock,
                                tags: form.tagsText.split(',').map((s) => s.trim()).filter(Boolean),
                                notes: form.notes.trim(),
                            },
                            localBatches
                        );
                    } finally {
                        setSaving(false);
                    }
                }}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            >
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
                    <h3 className="font-bold text-sm text-[#0F172A]">{t.editProductTitle}</h3>
                    <button type="button" disabled={saving} onClick={onClose} className="text-slate-400 hover:text-slate-700 disabled:opacity-40"><X className="w-5 h-5" /></button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.productName}</label>
                            <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.dciLabel}</label>
                            <input type="text" value={form.dci} onChange={(e) => setForm({ ...form, dci: e.target.value })} placeholder={t.dciPlaceholder} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.brandForm}</label>
                            <input type="text" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.stock}</label>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                readOnly={hasBatches}
                                value={hasBatches ? String(computedTotalStock) : form.stock}
                                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                                className={`w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums ${hasBatches ? 'bg-[#F1F5F9] text-[#475569] font-bold cursor-not-allowed' : 'bg-white'}`}
                            />
                            {hasBatches && <p className="text-[11px] text-[#475569] mt-1">{t.autoCalcBatches}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.providerBase} ({currency})</label>
                            <input type="number" min="0" step="0.01" value={form.providerPrice} onChange={(e) => setForm({ ...form, providerPrice: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums" />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.purchasePriceLabel} ({currency})</label>
                            <input type="number" min="0" step="0.01" value={form.purchasePriceInput} onChange={(e) => setForm({ ...form, purchasePriceInput: e.target.value })} placeholder={t.defaultPriceHint.replace('{price}', String(form.providerPrice))} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm tabular-nums placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#059669]/25 focus:border-[#059669]" />
                        </div>
                        <div className="sm:col-span-2">
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-[#059669]">{t.customOverride} ({currency})</label>
                                {form.customPriceInput !== '' && (
                                    <button type="button" onClick={() => setForm({ ...form, customPriceInput: '' })} className="text-[10px] font-bold text-slate-400 hover:text-[#DC2626]">
                                        {t.resetToProvider}
                                    </button>
                                )}
                            </div>
                            <input type="number" min="0" step="0.01" value={form.customPriceInput} onChange={(e) => setForm({ ...form, customPriceInput: e.target.value })} placeholder={t.defaultPriceHint.replace('{price}', String(form.providerPrice))} className="w-full h-10 px-3 rounded-xl border border-[#059669] text-sm font-bold tabular-nums bg-[#ECFDF5]" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.tagsComma}</label>
                            <input type="text" value={form.tagsText} onChange={(e) => setForm({ ...form, tagsText: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">{t.notes}</label>
                            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 rounded-xl border border-[#E2E8F0] text-sm" />
                        </div>
                    </div>

                    <div className="border-t border-[#E2E8F0] pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{t.batchesFefo}</span>
                            <button
                                type="button"
                                onClick={() => setLocalBatches((prev) => [...prev, { id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, productId: product.id, lot: '', expiry: '', serial: '', qty: 1 }])}
                                className="text-xs font-bold text-[#059669] hover:underline"
                            >
                                + {t.addBatchBtn}
                            </button>
                        </div>
                        {localBatches.map((b, i) => (
                            <div key={b.id} className="grid grid-cols-12 gap-2 items-center">
                                <input type="text" placeholder={t.lot} value={b.lot} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, lot: e.target.value } : x)))} className="col-span-4 h-9 px-2.5 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="date" value={b.expiry} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, expiry: e.target.value } : x)))} className="col-span-4 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-mono" />
                                <input type="number" min={1} step={1} required placeholder={t.qtyLabel} value={b.qty} onChange={(e) => setLocalBatches((prev) => prev.map((x, idx) => (idx === i ? { ...x, qty: e.target.value } : x)))} className="col-span-3 h-9 px-2 rounded-lg border border-[#E2E8F0] text-xs font-bold tabular-nums" />
                                <button type="button" onClick={() => setLocalBatches((prev) => prev.filter((_, idx) => idx !== i))} className="col-span-1 text-[#94A3B8] hover:text-[#DC2626] flex justify-center">
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" disabled={saving} onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 disabled:opacity-40">{t.cancel}</button>
                    <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold shadow-xs">{t.saveProduct}</button>
                </div>
            </form>
        </div>
    );
}

export function ConfirmDialog({ dialog, t, onCancel }) {
    useEffect(() => {
        if (!dialog) return;
        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onCancel();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [dialog, onCancel]);

    if (!dialog) return null;
    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-sm w-full p-6 space-y-4">
                <h3 className="text-base font-bold text-[#0F172A]">{dialog.title}</h3>
                <p className="text-sm text-[#475569]">{dialog.message}</p>
                <div className="flex justify-end gap-2 pt-2">
                    <button onClick={onCancel} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100">{t.cancel}</button>
                    <button
                        onClick={dialog.onConfirm}
                        className={`px-4 py-2 rounded-lg text-xs font-bold text-white ${dialog.danger ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#059669] hover:bg-[#047857]'}`}
                    >
                        {t.confirmAction}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function OwnerPinModal({ t, onClose, onUnlock }) {
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const inputRef = useRef(null);

    useEffect(() => {
        setTimeout(() => inputRef.current?.focus(), 60);
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape' && !busy) {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [busy, onClose]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const clean = pin.trim();
        if (!/^\d{4,6}$/.test(clean)) {
            setError(t.pinFormatError);
            return;
        }
        setBusy(true);
        setError('');
        try {
            const res = await onUnlock(clean);
            if (!res?.ok) {
                setPin('');
                if (res?.errorCode === 'PIN_LOCKED_OUT') {
                    setError(t.pinLockoutError.replace('{sec}', String(res.retryAfterSec ?? 30)));
                } else {
                    setError(t.pinWrongError);
                }
                setTimeout(() => inputRef.current?.focus(), 40);
            }
        } catch (err) {
            const code = String(err?.code || err?.errorCode || '').toUpperCase();
            const rawMsg = String(err?.message || '');
            if (code === 'LAN_UNAUTHORIZED' || /LAN_UNAUTHORIZED|Invalid pairing key/i.test(rawMsg)) {
                setError(t.errLanUnauthorized);
            } else if (code === 'LAN_TIMEOUT' || /LAN_TIMEOUT|timed out/i.test(rawMsg)) {
                setError(t.errLanTimeout);
            } else if (
                code === 'LAN_OFFLINE' ||
                /LAN_OFFLINE|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|LAN client is not connected/i.test(rawMsg)
            ) {
                setError(t.errLanOffline);
            } else {
                setError(rawMsg || t.pinWrongError);
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
            <form
                onSubmit={handleSubmit}
                className="bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl max-w-sm w-full overflow-hidden"
            >
                <div className="px-6 py-4 bg-slate-50 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
                            <Lock className="w-4 h-4" />
                        </div>
                        <h3 className="font-bold text-sm text-[#0F172A]">{t.ownerPinModalTitle}</h3>
                    </div>
                    <button type="button" disabled={busy} onClick={onClose} className="text-slate-400 hover:text-slate-700 disabled:opacity-40">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 space-y-4">
                    <p className="text-xs text-[#475569] leading-relaxed">{t.ownerPinModalSub}</p>
                    <div>
                        <input
                            ref={inputRef}
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={pin}
                            onChange={(e) => {
                                setPin(e.target.value.replace(/\D/g, ''));
                                if (error) setError('');
                            }}
                            placeholder={t.ownerPinPlaceholder}
                            className="w-full h-11 px-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-center text-lg font-mono font-bold tracking-[0.4em] text-[#0F172A] placeholder:tracking-normal placeholder:text-xs placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25"
                        />
                    </div>
                    {error && (
                        <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#DC2626]">
                            {error}
                        </div>
                    )}
                </div>

                <div className="px-6 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end gap-2">
                    <button type="button" disabled={busy} onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 disabled:opacity-40">
                        {t.cancel}
                    </button>
                    <button type="submit" disabled={busy || pin.length < 4} className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-xs font-bold shadow-xs">
                        {t.ownerPinUnlockAction}
                    </button>
                </div>
            </form>
        </div>
    );
}
