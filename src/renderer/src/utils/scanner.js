// ============================================================================
// MULTI-FORMAT CODE PARSER & USB HID KEY HELPERS
// (GS1 DataMatrix, JSON QR, EAN-13/8, UPC-A, Code 128, AZERTY fix, <GS>)
// ============================================================================

const VARIABLE_AI3_SKIP = new Set(['710', '711', '712', '713', '714', '715', '240']);

export function parseGs1Expiry(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return '';
    const yy = parseInt(yymmdd.slice(0, 2), 10);
    const mm = parseInt(yymmdd.slice(2, 4), 10);
    let dd = parseInt(yymmdd.slice(4, 6), 10);
    if (mm < 1 || mm > 12) return '';
    const year = 2000 + yy;
    if (dd === 0) dd = new Date(year, mm, 0).getDate(); // GS1 DD=00 -> last day of month
    const maxDay = new Date(year, mm, 0).getDate();
    if (dd < 1 || dd > maxDay) return '';
    return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

export function isGroupSeparatorKeyEvent(e) {
    if (!e) return false;
    if (e.key === '\x1d' || e.key === 'GroupSeparator') return true;
    return Boolean(
        e.ctrlKey && !e.altKey && !e.metaKey && (e.key === ']' || e.code === 'BracketRight')
    );
}

export function parseScannedCode(rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) {
        return {
            raw: '',
            format: 'Unknown',
            lookupCode: '',
            altCodes: [],
            gtin: '',
            lot: '',
            expiry: '',
            serial: '',
            prefill: null,
        };
    }

    const cleaned = raw
        .replace(/^(\]d2|\]Q3|\]E0|\]C1|\]d1)/i, '')
        .replace(/<GS>/gi, '\x1D')
        .replace(/\\x1D/gi, '\x1D');

    // 1) JSON QR code
    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
        try {
            const obj = JSON.parse(cleaned);
            if (obj && typeof obj === 'object') {
                const lookupCode = String(obj.code || obj.gtin || obj.barcode || raw).trim();
                const altCodes =
                    lookupCode.length === 14 && lookupCode.startsWith('0') ? [lookupCode.slice(1)] : [];
                return {
                    raw,
                    format: 'QR Code',
                    lookupCode,
                    altCodes,
                    gtin: obj.gtin || (lookupCode.length === 14 ? lookupCode : ''),
                    lot: obj.lot ? String(obj.lot) : '',
                    expiry: obj.expiry ? String(obj.expiry) : '',
                    serial: obj.serial ? String(obj.serial) : '',
                    prefill: {
                        name: obj.name ? String(obj.name) : '',
                        price: obj.price !== undefined ? String(obj.price) : '',
                        brand: obj.brand ? String(obj.brand) : '',
                        tags: Array.isArray(obj.tags)
                            ? obj.tags.join(', ')
                            : obj.tags
                              ? String(obj.tags)
                              : '',
                        stock: obj.stock !== undefined ? String(obj.stock) : '1',
                        notes: obj.notes ? String(obj.notes) : '',
                    },
                };
            }
        } catch {
            // Fallback to standard parsing
        }
    }

    // 2) Parenthesized GS1: (01)...(17)...(15)...(10)...(21)...
    if (/\(01\)\d{14}/.test(cleaned)) {
        const gtin = (cleaned.match(/\(01\)(\d{14})/) || [])[1] || '';
        const exp17Match = cleaned.match(/\(17\)(\d{6})/);
        const exp15Match = cleaned.match(/\(15\)(\d{6})/);
        const exp = exp17Match ? parseGs1Expiry(exp17Match[1]) : exp15Match ? parseGs1Expiry(exp15Match[1]) : '';
        const lot = (cleaned.match(/\(10\)([^\(\x1D]+)/) || [])[1] || '';
        const serial = (cleaned.match(/\(21\)([^\(\x1D]+)/) || [])[1] || '';
        return {
            raw,
            format: 'GS1 DataMatrix',
            lookupCode: gtin,
            altCodes: gtin.startsWith('0') ? [gtin.slice(1)] : [],
            gtin,
            lot: lot.trim(),
            expiry: exp,
            serial: serial.trim(),
            prefill: null,
        };
    }

    // 3) Unparenthesized raw GS1 starting with 01 + 14 digits
    const strippedGs = cleaned.replace(/^\x1D+/, '');
    if (/^01\d{14}/.test(strippedGs) && strippedGs.length > 16) {
        let pos = 0;
        let gtin = '';
        let expiry = '';
        let hasAi17 = false;
        let bestBeforeExpiry = '';
        let lot = '';
        let serial = '';

        while (pos < strippedGs.length) {
            if (strippedGs[pos] === '\x1D') {
                pos += 1;
                continue;
            }

            // Check variable-length 3-digit AIs before 2-digit AIs
            if (pos + 3 <= strippedGs.length) {
                const ai3 = strippedGs.slice(pos, pos + 3);
                if (VARIABLE_AI3_SKIP.has(ai3)) {
                    pos += 3;
                    const nextGs = strippedGs.indexOf('\x1D', pos);
                    pos = nextGs !== -1 ? nextGs + 1 : strippedGs.length;
                    continue;
                }
            }

            if (pos + 2 > strippedGs.length) break;
            const ai2 = strippedGs.slice(pos, pos + 2);

            if (ai2 === '01') {
                if (pos + 16 > strippedGs.length) break;
                gtin = strippedGs.slice(pos + 2, pos + 16);
                pos += 16;
            } else if (ai2 === '11' || ai2 === '13') {
                if (pos + 8 > strippedGs.length) break;
                pos += 8;
            } else if (ai2 === '15') {
                if (pos + 8 > strippedGs.length) break;
                bestBeforeExpiry = parseGs1Expiry(strippedGs.slice(pos + 2, pos + 8));
                pos += 8;
            } else if (ai2 === '17') {
                if (pos + 8 > strippedGs.length) break;
                hasAi17 = true;
                expiry = parseGs1Expiry(strippedGs.slice(pos + 2, pos + 8));
                pos += 8;
            } else if (ai2 === '10') {
                pos += 2;
                const nextGs = strippedGs.indexOf('\x1D', pos);
                if (nextGs !== -1) {
                    lot = strippedGs.slice(pos, nextGs);
                    pos = nextGs + 1;
                } else {
                    lot = strippedGs.slice(pos);
                    pos = strippedGs.length;
                }
            } else if (ai2 === '21') {
                pos += 2;
                const nextGs = strippedGs.indexOf('\x1D', pos);
                if (nextGs !== -1) {
                    serial = strippedGs.slice(pos, nextGs);
                    pos = nextGs + 1;
                } else {
                    serial = strippedGs.slice(pos);
                    pos = strippedGs.length;
                }
            } else if (ai2 === '30') {
                pos += 2;
                const nextGs = strippedGs.indexOf('\x1D', pos);
                pos = nextGs !== -1 ? nextGs + 1 : strippedGs.length;
            } else {
                break;
            }
        }

        if (gtin) {
            return {
                raw,
                format: 'GS1 DataMatrix',
                lookupCode: gtin,
                altCodes: gtin.startsWith('0') ? [gtin.slice(1)] : [],
                gtin,
                lot: lot.trim(),
                expiry: hasAi17 ? expiry : bestBeforeExpiry,
                serial: serial.trim(),
                prefill: null,
            };
        }
    }

    // 4) 1D Barcodes
    if (/^\d{13}$/.test(cleaned)) {
        return {
            raw,
            format: 'EAN-13',
            lookupCode: cleaned,
            altCodes: [`0${cleaned}`],
            gtin: `0${cleaned}`,
            lot: '',
            expiry: '',
            serial: '',
            prefill: null,
        };
    }
    if (/^\d{8}$/.test(cleaned)) {
        return {
            raw,
            format: 'EAN-8',
            lookupCode: cleaned,
            altCodes: [],
            gtin: '',
            lot: '',
            expiry: '',
            serial: '',
            prefill: null,
        };
    }
    if (/^\d{12}$/.test(cleaned)) {
        return {
            raw,
            format: 'UPC-A',
            lookupCode: cleaned,
            altCodes: [`0${cleaned}`, `00${cleaned}`],
            gtin: `00${cleaned}`,
            lot: '',
            expiry: '',
            serial: '',
            prefill: null,
        };
    }

    const isQrLike = /[-_:\/]/.test(cleaned) || /[A-Za-z]/.test(cleaned);
    return {
        raw,
        format: isQrLike ? 'QR Code' : 'Code 128',
        lookupCode: cleaned,
        altCodes: [],
        gtin: '',
        lot: '',
        expiry: '',
        serial: '',
        prefill: null,
    };
}

export const AZERTY_MAP = {
    '&': '1',
    é: '2',
    '"': '3',
    "'": '4',
    '(': '5',
    '-': '6',
    è: '7',
    _: '8',
    ç: '9',
    à: '0',
    a: 'q',
    A: 'Q',
    z: 'w',
    Z: 'W',
    q: 'a',
    Q: 'A',
    w: 'z',
    W: 'Z',
    ',': 'm',
    '?': 'M',
    ';': ',',
    ':': '.',
    '!': '/',
};

export const translateAzertyKey = (k) => (k.length === 1 ? AZERTY_MAP[k] || k : k);
