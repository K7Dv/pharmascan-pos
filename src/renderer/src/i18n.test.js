import { describe, expect, it } from 'vitest';
import { I18N } from './i18n.js';

function extractPlaceholders(str) {
    return Array.from(new Set(String(str).match(/\{[a-zA-Z0-9_]+\}/g) || [])).sort();
}

describe('I18N trilingual parity (en / fr / ar)', () => {
    const locales = ['en', 'fr', 'ar'];

    it('contains en, fr, and ar with 100% identical key sets', () => {
        for (const loc of locales) {
            expect(I18N[loc]).toBeTruthy();
        }
        const enKeys = Object.keys(I18N.en).sort();
        expect(enKeys.length).toBeGreaterThan(0);

        for (const loc of ['fr', 'ar']) {
            const locKeys = Object.keys(I18N[loc]).sort();
            const missing = enKeys.filter((k) => !locKeys.includes(k));
            const extra = locKeys.filter((k) => !enKeys.includes(k));
            expect({ loc, missing, extra }).toEqual({ loc, missing: [], extra: [] });
        }
    });

    it('has non-empty trimmed strings for every key in every language', () => {
        const empty = [];
        for (const loc of locales) {
            for (const [key, val] of Object.entries(I18N[loc])) {
                if (typeof val !== 'string' || val.trim().length === 0) {
                    empty.push(`${loc}.${key}`);
                }
            }
        }
        expect(empty).toEqual([]);
    });

    it('preserves identical {placeholder} tokens across en, fr, and ar', () => {
        const mismatches = [];
        for (const key of Object.keys(I18N.en)) {
            const expected = extractPlaceholders(I18N.en[key]);
            for (const loc of ['fr', 'ar']) {
                const actual = extractPlaceholders(I18N[loc][key]);
                if (expected.join(',') !== actual.join(',')) {
                    mismatches.push({ key, loc, expected, actual });
                }
            }
        }
        expect(mismatches).toEqual([]);
    });

    it('uses dynamic {days} placeholder for expiry threshold labels without hardcoded 90', () => {
        for (const loc of locales) {
            expect(I18N[loc].nearExpiryFilter).toContain('{days}');
            expect(I18N[loc].nearExpiryFilter).not.toContain('90');
            expect(I18N[loc].expiringSoon).toContain('{days}');
            expect(I18N[loc].expiringSoon).not.toContain('90');
        }
    });
});
