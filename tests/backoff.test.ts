import { describe, expect, it } from 'vitest';

import { MAX_WAIT, retryAfterMs, throttleWaitMs } from '../supabase/functions/_shared/backoff';

const MIN = 60_000;
const NOW = Date.parse('2026-12-21T10:00:00Z');

describe('retryAfterMs', () => {
    it('reads seconds', () => {
        expect(retryAfterMs('120', NOW)).toBe(120_000);
        expect(retryAfterMs(' 0 ', NOW)).toBe(0);
    });
    it('reads an HTTP date', () => {
        expect(retryAfterMs('Mon, 21 Dec 2026 10:05:00 GMT', NOW)).toBe(5 * MIN);
    });
    it('treats a date in the past as now', () => {
        expect(retryAfterMs('Mon, 21 Dec 2026 09:00:00 GMT', NOW)).toBe(0);
    });
    it('ignores a missing or unreadable header', () => {
        expect(retryAfterMs(null, NOW)).toBeNull();
        expect(retryAfterMs('', NOW)).toBeNull();
        expect(retryAfterMs('soon', NOW)).toBeNull();
        expect(retryAfterMs('-5', NOW)).toBeNull();
    });
});

describe('throttleWaitMs', () => {
    it('follows Retry-After', () => {
        expect(throttleWaitMs(90_000, 1)).toBe(90_000);
        expect(throttleWaitMs(0, 3)).toBe(0);
    });
    it('caps a very long Retry-After', () => {
        expect(throttleWaitMs(24 * 60 * MIN, 1)).toBe(MAX_WAIT);
    });
    it('without Retry-After doubles from a minute up to ten', () => {
        expect([1, 2, 3, 4, 5, 9].map((n) => throttleWaitMs(null, n) / MIN)).toEqual([1, 2, 4, 8, 10, 10]);
    });
});
