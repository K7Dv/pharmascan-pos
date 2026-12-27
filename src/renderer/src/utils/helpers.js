// ============================================================================
// PURE HELPERS (Expiry, Formatting, CSV, Badges, FEFO Stock, Downloads)
// ============================================================================

export function getDaysUntil(dateStr) {
    if (!dateStr) return null;
    const target = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(dateStr, thresholdDays = 90) {
    const days = getDaysUntil(dateStr);
    if (days === null) return { status: 'none', days: null };
    if (days < 0) return { status: 'expired', days };
    if (days <= thresholdDays) return { status: 'near', days };
    return { status: 'valid', days };
}

export function formatPrice(val, currency = 'DA') {
    const num = Number(val);
    if (Number.isNaN(num)) return `0 ${currency}`;
    return `${num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${currency}`;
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
    return { headers: rows[0].map((h, i) => h || `Column ${i + 1}`), rows: rows.slice(1), delimiter };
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

export function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}
