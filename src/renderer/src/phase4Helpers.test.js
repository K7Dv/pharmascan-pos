import { describe, it, expect } from 'vitest';
import { getLocalDateStamp } from './utils/helpers.js';

describe('getLocalDateStamp', () => {
  it('formats single-digit month and day with leading zeros using local calendar time', () => {
    // Late evening local time that may shift to the next day in UTC for negative offsets
    // or early morning shift to previous day in UTC for positive offsets
    expect(getLocalDateStamp(new Date(2026, 0, 5, 23, 55, 0, 0))).toBe('2026-01-05');
    expect(getLocalDateStamp(new Date(2026, 0, 5, 0, 5, 0, 0))).toBe('2026-01-05');
  });

  it('formats year-end and leap-day dates accurately', () => {
    expect(getLocalDateStamp(new Date(2026, 11, 31, 0, 5, 0, 0))).toBe('2026-12-31');
    expect(getLocalDateStamp(new Date(2026, 11, 31, 23, 59, 59, 999))).toBe('2026-12-31');
    expect(getLocalDateStamp(new Date(2024, 1, 29, 12, 0, 0, 0))).toBe('2024-02-29');
  });
});
