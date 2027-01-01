import React from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatPrice, getSellableStock, isProductAllExpired } from '../utils/helpers.js';

export default function CounterBasket({
    t,
    settings,
    products,
    batches,
    basket,
    basketOpen,
    setBasketOpen,
    autoAddToBasket,
    setAutoAddToBasket,
    basketTotal,
    basketUnitCount,
    cashGiven,
    setCashGiven,
    cashGivenNum,
    cashInsufficient,
    changeDue,
    remainingDue,
    saleBusy,
    setInputFocused,
    updateBasketQty,
    removeBasketItem,
    clearBasket,
    handleConfirmSale,
    lanOffline = false,
}) {
    return (
        <aside className={`${basketOpen ? 'xl:col-span-4' : 'xl:col-span-12'} xl:sticky xl:top-20`}>
            <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
                {/* Basket Header */}
                <div className="px-4 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 bg-[#F8FAFC]">
                    <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                            <ShoppingBag className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0F172A] truncate">{t.basketTitle}</div>
                            <div className="text-[11px] text-[#475569] tabular-nums">
                                {basketUnitCount} {t.itemsLabel}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={() => setBasketOpen((v) => !v)}
                        className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
                        aria-label={t.basketTitle}
                    >
                        {basketOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                </div>

                {basketOpen && (
                    <div className="p-4 space-y-4">
                        {/* Auto-Add Toggle */}
                        <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0]">
                            <span className="text-xs font-semibold text-[#0F172A]">{t.autoAddToggle}</span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={autoAddToBasket}
                                onClick={() => setAutoAddToBasket((v) => !v)}
                                className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 flex items-center ${autoAddToBasket ? 'bg-[#059669]' : 'bg-[#94A3B8]'}`}
                            >
                                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${autoAddToBasket ? 'translate-x-5' : 'translate-x-0'}`} />
                            </button>
                        </div>

                        {/* Line Items */}
                        {basket.length > 0 ? (
                            <div className="space-y-2 max-h-64 overflow-y-auto pe-0.5">
                                {basket.map((item) => {
                                    const liveProd = products.find((p) => p.id === item.productId);
                                    const available = getSellableStock(liveProd, batches);
                                    const allExpired = isProductAllExpired(item.productId, batches);
                                    const atMax = item.qty >= available;
                                    const plusDisabled = atMax || allExpired;
                                    return (
                                        <div key={item.productId} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="text-xs font-bold text-[#0F172A] truncate">{item.name}</div>
                                                    <div className="flex items-center gap-2 text-[11px] text-[#475569] tabular-nums">
                                                        <span>{formatPrice(item.unitPrice, settings.currency)}</span>
                                                        {atMax && (
                                                            <span className="px-1.5 py-0.2 rounded bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] font-bold text-[10px]">
                                                                {t.maxAvailable.replace('{count}', String(available))}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => removeBasketItem(item.productId)}
                                                    className="p-1 rounded-md text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors shrink-0"
                                                    aria-label={t.removeItemLabel}
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-white">
                                                    <button
                                                        onClick={() => updateBasketQty(item.productId, -1)}
                                                        className="px-2 py-0.5 text-xs font-bold text-[#475569] hover:bg-[#F1F5F9] rounded-s-lg"
                                                    >
                                                        −
                                                    </button>
                                                    <span className="px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#0F172A] border-x border-[#E2E8F0]">
                                                        {item.qty}
                                                    </span>
                                                    <button
                                                        disabled={plusDisabled}
                                                        onClick={() => updateBasketQty(item.productId, 1)}
                                                        className={`px-2 py-0.5 text-xs font-bold rounded-e-lg transition-colors ${
                                                            plusDisabled
                                                                ? 'text-[#94A3B8] cursor-not-allowed bg-[#F1F5F9]'
                                                                : 'text-[#475569] hover:bg-[#F1F5F9]'
                                                        }`}
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                                <div className="text-xs font-extrabold tabular-nums text-[#0F172A]">
                                                    {formatPrice(item.unitPrice * item.qty, settings.currency)}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="py-7 px-3 text-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC]">
                                <ShoppingBag className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" />
                                <p className="text-xs text-[#475569] leading-relaxed">{t.basketEmpty}</p>
                            </div>
                        )}

                        {/* Total */}
                        <div className="pt-3 border-t border-[#E2E8F0] flex items-baseline justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#475569]">{t.basketTotal}</span>
                            <span className="text-2xl font-black tabular-nums text-[#0F172A]">
                                {formatPrice(basketTotal, settings.currency)}
                            </span>
                        </div>

                        {/* Change Calculator */}
                        <div className="space-y-2.5">
                            <label className="block text-xs font-semibold text-[#475569]">{t.cashGiven} ({settings.currency})</label>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                value={cashGiven}
                                onFocus={() => setInputFocused(true)}
                                onBlur={() => setInputFocused(false)}
                                onChange={(e) => setCashGiven(e.target.value)}
                                placeholder={t.cashPlaceholder}
                                className="w-full h-10 px-3 rounded-xl bg-white border border-[#E2E8F0] text-sm font-bold tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/25 transition-all"
                            />
                            <div className="grid grid-cols-4 gap-1.5">
                                {[500, 1000, 2000].map((amt) => (
                                    <button
                                        key={amt}
                                        type="button"
                                        onClick={() => setCashGiven((prev) => String((Number(prev) || 0) + amt))}
                                        className="py-1.5 rounded-lg text-[11px] font-bold tabular-nums bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border border-[#E2E8F0] transition-colors"
                                    >
                                        +{amt}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setCashGiven(basketTotal > 0 ? String(basketTotal) : '')}
                                    className="py-1.5 rounded-lg text-[11px] font-bold bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border border-[#E2E8F0] transition-colors"
                                >
                                    {t.exactCash}
                                </button>
                            </div>

                            {basketTotal > 0 && cashGiven !== '' && cashGivenNum >= basketTotal && (
                                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs">
                                    <span className="font-bold text-[#059669]">{t.changeDue}</span>
                                    <span className="text-base font-black tabular-nums text-[#059669]">
                                        {formatPrice(changeDue, settings.currency)}
                                    </span>
                                </div>
                            )}
                            {remainingDue > 0 && (
                                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs">
                                    <span className="font-bold text-[#DC2626]">{t.remainingDue}</span>
                                    <span className="text-base font-black tabular-nums text-[#DC2626]">
                                        {formatPrice(remainingDue, settings.currency)}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Basket Actions */}
                        <div className="space-y-2 pt-1">
                            <button
                                type="button"
                                disabled={basket.length === 0 || saleBusy || cashInsufficient || lanOffline}
                                onClick={handleConfirmSale}
                                className="w-full py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-40 text-white text-sm font-bold shadow-xs inline-flex items-center justify-center gap-2 transition-colors"
                            >
                                <CheckCircle2 className="w-4 h-4" /> {lanOffline ? t.lanCheckoutDisabledOffline : t.confirmSale}
                            </button>
                            <button
                                type="button"
                                disabled={basket.length === 0 && cashGiven === ''}
                                onClick={clearBasket}
                                className="w-full py-2 px-4 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:border-[#DC2626] hover:text-[#B91C1C] disabled:opacity-40 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <Trash2 className="w-3.5 h-3.5" /> {t.clearBasket}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </aside>
    );
}
