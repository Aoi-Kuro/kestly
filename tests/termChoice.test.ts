import { describe, expect, it } from 'vitest';

import { addingOpen, keyDatesFor } from '../src/lib/keydates';
import { RECORDED } from '../src/lib/seatHistory';
import { hashOf, parseHash } from '../src/lib/termChoice';

describe('the semester in the address', () => {
    it('comes back as it was written, with and without a course', () => {
        expect(parseHash(hashOf('826'))).toEqual({ term: '826', course: null });
        for (const course of ['ANT 110', 'ANT 214/SOC 214', '100% X']) expect(parseHash(hashOf('826', course))).toEqual({ term: '826', course });
    });
    it('reads links from before it was there, empty and broken ones', () => {
        expect(parseHash('#ANT%20110')).toEqual({ course: 'ANT 110' });
        expect(parseHash('')).toEqual({ course: null });
        expect(parseHash('#826/')).toEqual({ term: '826', course: null });
        expect(parseHash('#%')).toEqual({ course: '%' });
    });
});

const BASES = Object.keys(import.meta.glob('/public/data/tide-base-*.json'));

describe('recorded semesters', () => {
    it('each has its registration dates and the numbers from before it', () => {
        for (const t of RECORDED) {
            expect(keyDatesFor(t.id), t.id).toBeTruthy();
            expect(BASES).toContain(`/public/data/tide-base-${t.id}.json`);
        }
    });
    it('are active up to the add deadline, then finished', () => {
        const end = Date.parse('2027-01-22T17:30:00+05:00');
        expect(addingOpen('826', end - 1)).toBe(true);
        expect(addingOpen('826', end)).toBe(false);
        expect(addingOpen('000', end)).toBeUndefined();
    });
    it('newest first', () => {
        const starts = RECORDED.map((t) => keyDatesFor(t.id)!.classesStart);
        expect(starts).toEqual([...starts].sort((a, b) => b - a));
    });
});
