// ============================================================================
// PURE HELPERS (Expiry, Formatting, CSV, Badges, FEFO Stock, Downloads)
// ============================================================================

export function getDaysUntil(dateStr, nowDate = new Date()) {
    if (!dateStr) return null;
    const target = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const today = new Date(nowDate.getTime());
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(dateStr, thresholdDays = 90, nowDate = new Date()) {
    const days = getDaysUntil(dateStr, nowDate);
    if (days === null) return { status: 'none', days: null };
    if (days < 0) return { status: 'expired', days };
    if (days <= thresholdDays) return { status: 'near', days };
    return { status: 'valid', days };
}

export function formatPrice(val, currency = 'DA') {
    const num = Number(val);
    if (Number.isNaN(num)) return `0 ${currency}`;
    const formatted = num
        .toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
        .replace(/[\u00A0\u202F]/g, ' ');
    return `${formatted} ${currency}`;
}

export function getFinalPrice(p) {
    return p.customPrice !== null && p.customPrice !== undefined && p.customPrice !== ''
        ? Number(p.customPrice)
        : Number(p.providerPrice || 0);
}

export function hasCustomOverride(p) {
    return (
        p.customPrice !== null &&
        p.customPrice !== undefined &&
        p.customPrice !== '' &&
        Number(p.customPrice) !== Number(p.providerPrice)
    );
}

export function parseCsvRobust(text) {
    const cleaned = text.replace(/^\uFEFF/, '').trim();
    if (!cleaned) return { headers: [], rows: [], delimiter: ',' };
    const firstLine = cleaned.split(/\r?\n/)[0] || '';
    const semi = (firstLine.match(/;/g) || []).length;
    const tab = (firstLine.match(/\t/g) || []).length;
    const comma = (firstLine.match(/,/g) || []).length;
    let delimiter = ',';
    if (semi >= comma && semi >= tab && semi > 0) delimiter = ';';
    else if (tab >= comma && tab > semi && tab > 0) delimiter = '\t';

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < cleaned.length; i++) {
        const ch = cleaned[i];
        const next = cleaned[i + 1];
        if (inQuotes) {
            if (ch === '"' && next === '"') {
                field += '"';
                i++;
            } else if (ch === '"') inQuotes = false;
            else field += ch;
        } else {
            if (ch === '"') inQuotes = true;
            else if (ch === delimiter) {
                row.push(field.trim());
                field = '';
            } else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && next === '\n') i++;
                row.push(field.trim());
                if (row.some((c) => c !== '')) rows.push(row);
                row = [];
                field = '';
            } else field += ch;
        }
    }
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    if (rows.length === 0) return { headers: [], rows: [], delimiter };
    return { headers: rows[0].map((h, i) => h || `Colonne ${i + 1}`), rows: rows.slice(1), delimiter };
}

export function getTagStyle() {
    return 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]';
}

export function getFormatBadgeStyle() {
    return 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]';
}

export function getActiveProductBatches(productId, allBatches) {
    if (!productId || !Array.isArray(allBatches)) return [];
    return allBatches
        .filter((b) => b.productId === productId && Number(b.qty) > 0)
        .sort((a, b) => {
            const aExp = String(a.expiry || '').trim();
            const bExp = String(b.expiry || '').trim();
            if (!aExp && !bExp) return 0;
            if (!aExp) return 1;
            if (!bExp) return -1;
            return aExp.localeCompare(bExp);
        });
}

export function getAvailableStock(product, allBatches) {
    if (!product) return 0;
    const active = getActiveProductBatches(product.id, allBatches);
    if (active.length > 0) {
        return active.reduce((sum, b) => sum + Number(b.qty || 0), 0);
    }
    return Math.max(0, Math.floor(Number(product.stock) || 0));
}

export function getSellableStock(product, allBatches, nowDate = new Date()) {
    if (!product) return 0;
    const active = getActiveProductBatches(product.id, allBatches);
    if (active.length > 0) {
        return active.reduce((sum, b) => {
            if (getExpiryStatus(b.expiry, 90, nowDate).status === 'expired') return sum;
            return sum + Number(b.qty || 0);
        }, 0);
    }
    return Math.max(0, Math.floor(Number(product.stock) || 0));
}

export function doesScanMatchProduct(parsedScan, product) {
    if (!parsedScan || !product) return false;
    const scanCodes = [parsedScan.lookupCode, parsedScan.gtin, ...(parsedScan.altCodes || [])]
        .filter(Boolean)
        .map((c) => String(c).toLowerCase());
    if (scanCodes.length === 0) return false;
    const prodCodes = [product.code, ...(product.altCodes || [])]
        .filter(Boolean)
        .map((c) => String(c).toLowerCase());
    return scanCodes.some((c) => prodCodes.includes(c));
}

export function isScannedBoxExpired(parsedScan, nowDate = new Date()) {
    const expiry = String(parsedScan?.expiry || '').trim();
    if (!expiry) return false;
    return getExpiryStatus(expiry, 90, nowDate).status === 'expired';
}

export function isProductAllExpired(productId, allBatches, nowDate = new Date()) {
    const active = getActiveProductBatches(productId, allBatches);
    if (active.length === 0) return false;
    return active.every((b) => Boolean(String(b.expiry || '').trim()) && getExpiryStatus(b.expiry, 90, nowDate).status === 'expired');
}

export function isScannedBatchNew(productId, parsedScan, allBatches) {
    if (!productId || !parsedScan) return false;
    const lot = String(parsedScan.lot || '').trim();
    const expiry = String(parsedScan.expiry || '').trim();
    if (!lot && !expiry) return false;
    const active = getActiveProductBatches(productId, allBatches);
    if (lot) {
        const lowerLot = lot.toLowerCase();
        return !active.some((b) => String(b.lot || '').trim().toLowerCase() === lowerLot);
    }
    return !active.some((b) => String(b.lot || '').trim() === '' && String(b.expiry || '').trim() === expiry);
}

export function reconcileBasketWithState(basket, products, batches, nowDate = new Date()) {
    if (!Array.isArray(basket) || basket.length === 0) {
        return { nextBasket: basket, changed: false, removedNames: [], adjustedNames: [] };
    }
    let changed = false;
    const removedNames = [];
    const adjustedNames = [];
    const nextBasket = [];

    for (const item of basket) {
        const liveProduct = products.find((p) => p.id === item.productId);
        if (!liveProduct) {
            changed = true;
            removedNames.push(item.name);
            continue;
        }
        const available = getSellableStock(liveProduct, batches, nowDate);
        const allExpired = isProductAllExpired(liveProduct.id, batches, nowDate);
        if (available <= 0 || allExpired) {
            changed = true;
            removedNames.push(liveProduct.name);
            continue;
        }
        const nextQty = Math.min(Number(item.qty || 0), available);
        const nextUnitPrice = getFinalPrice(liveProduct);
        const nextName = liveProduct.name;
        const nextCode = liveProduct.code;
        if (nextQty !== item.qty) {
            changed = true;
            adjustedNames.push(liveProduct.name);
        }
        if (nextUnitPrice !== item.unitPrice || nextName !== item.name || nextCode !== item.code) {
            changed = true;
        }
        nextBasket.push({
            ...item,
            code: nextCode,
            name: nextName,
            unitPrice: nextUnitPrice,
            qty: nextQty,
        });
    }

    if (!changed) {
        return { nextBasket: basket, changed: false, removedNames: [], adjustedNames: [] };
    }
    return { nextBasket, changed, removedNames, adjustedNames };
}

export function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

export function getLocalDateStamp(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildReportCsv(report, currency = 'DA') {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const money = (v) => Number(v || 0).toFixed(2);
    const qty = (v) => Number(v || 0);
    const header = [
        'Produit',
        'Code',
        'Statut',
        'Qté Achetée',
        `Prix Achat Moy.(${currency})`,
        `Total Achats(${currency})`,
        'Qté Vendue',
        `Prix Vente Moy.(${currency})`,
        `Total Ventes(${currency})`,
        `Net(${currency})`,
    ];
    const lines = [header.map(esc).join(',')];
    const items = Array.isArray(report?.products) ? report.products : [];
    for (const p of items) {
        lines.push(
            [
                esc(p.name),
                esc(p.code),
                esc(p.isDeleted ? 'Supprimé' : 'Actif'),
                qty(p.qtyBought),
                money(p.avgBuyPrice),
                money(p.totalBought),
                qty(p.qtySold),
                money(p.avgSellPrice),
                money(p.totalSold),
                money(p.net),
            ].join(',')
        );
    }
    const s = report?.summary || {};
    lines.push(
        [
            esc('TOTAL'),
            esc(''),
            esc(''),
            qty(s.totalPurchasesUnits),
            '',
            money(s.totalPurchasesCost),
            qty(s.totalSalesUnits),
            '',
            money(s.totalSalesRevenue),
            money(s.netBalance),
        ].join(',')
    );
    return '\uFEFF' + lines.join('\n');
}

export function findInStockGenerics(product, allProducts, allBatches, nowDate = new Date()) {
    if (!product || !Array.isArray(allProducts)) return [];
    const targetDci = String(product.dci || '').trim().toLowerCase();
    if (!targetDci) return [];
    return allProducts
        .filter((p) => {
            if (!p || p.id === product.id) return false;
            if (String(p.dci || '').trim().toLowerCase() !== targetDci) return false;
            if (getSellableStock(p, allBatches, nowDate) <= 0) return false;
            if (isProductAllExpired(p.id, allBatches, nowDate)) return false;
            return true;
        })
        .sort(
            (a, b) =>
                getFinalPrice(a) - getFinalPrice(b) ||
                String(a.name || '').localeCompare(String(b.name || ''))
        );
}
