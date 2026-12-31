import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, I18N, T } from './i18n.js';

describe('I18N French-only configuration', () => {
    it('contains only the fr locale (en and ar removed)', () => {
        expect(Object.keys(I18N)).toEqual(['fr']);
        expect(I18N.en).toBeUndefined();
        expect(I18N.ar).toBeUndefined();
        expect(T).toBe(I18N.fr);
    });

    it('has non-empty trimmed strings for every key in I18N.fr', () => {
        const empty = [];
        for (const [key, val] of Object.entries(I18N.fr)) {
            if (typeof val !== 'string' || val.trim().length === 0) {
                empty.push(key);
            }
        }
        expect(empty).toEqual([]);
    });

    it('uses dynamic {days} placeholder for expiry threshold labels without hardcoded 90', () => {
        expect(I18N.fr.nearExpiryFilter).toContain('{days}');
        expect(I18N.fr.nearExpiryFilter).not.toContain('90');
        expect(I18N.fr.expiringSoon).toContain('{days}');
        expect(I18N.fr.expiringSoon).not.toContain('90');
    });

    it('defaults settings.language to fr', () => {
        expect(DEFAULT_SETTINGS.language).toBe('fr');
    });
});
