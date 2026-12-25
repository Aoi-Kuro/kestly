import { describe, expect, it } from 'vitest';

import { closedWith, fillWith, firstSeats, freeAt, stateAt, totalOf } from '../src/tide/series';
import type { SectionSeries } from '../src/tide/series';

const sec = (st: string, changes: [number, number | null, number | null][], extra: Partial<SectionSeries> = {}): SectionSeries => ({
    key: `X|${st}`, st, type: 'R', cap0: changes[0][2] ?? 0, changes: changes.map(([t, enr, cap]) => ({ t, enr, cap })), ...extra,
});

describe('totalOf: the "All" line of a type', () => {
    it('sums enrolled and capacity at every change of any section', () => {
        const a = sec('1R', [[0, 0, 30], [10, 12, 30], [30, 30, 30]]);
        const b = sec('2R', [[0, 0, 30], [20, 5, 30], [40, 5, 40]]);
        const all = totalOf('X|All R', 'R', [a, b]);
        expect(all.cap0).toBe(60);
        expect(all.st).toBe('All');
        expect([10, 20, 30, 40].map((t) => stateAt(all, t))).toEqual([
            { enr: 12, cap: 60 }, { enr: 17, cap: 60 }, { enr: 35, cap: 60 }, { enr: 35, cap: 70 },
        ]);
    });

    it('a section that never had seats adds nothing to the 100% line', () => {
        const all = totalOf('X|All R', 'R', [sec('1R', [[0, 0, 0], [50, null, null]], { cap0: 1 }), sec('2R', [[0, 0, 35], [10, 35, 35]])]);
        expect(all.cap0).toBe(35);
    });

    it('a course added later is measured by its own first capacity', () => {
        expect(firstSeats([sec('1L', [[60, 0, 50]], { addedAt: 60 })])).toBe(50);
    });

    it('a removed section stops counting; a new one counts but not in the 100% line', () => {
        const a = sec('1R', [[0, 10, 30], [50, null, null]]);
        const b = sec('2R', [[0, 20, 30]]);
        const c = sec('3R', [[60, 4, 30]], { addedAt: 60 });
        const all = totalOf('X|All R', 'R', [a, b, c]);
        expect(all.cap0).toBe(60);
        expect(stateAt(all, 55)).toEqual({ enr: 20, cap: 30 });
        expect(stateAt(all, 60)).toEqual({ enr: 24, cap: 60 });
    });
});

describe('closed sections', () => {
    const now = (s: SectionSeries) => stateAt(s, 100)!;
    it('capacity cut to 0 is closed and full, also once everyone left', () => {
        for (const s of [sec('1T', [[0, 0, 65], [10, 27, 65], [20, 27, 0]]), sec('1T', [[0, 9, 65], [20, 0, 0]])]) {
            expect([closedWith(s, now(s)), fillWith(s, now(s))]).toEqual([true, 1]);
        }
    });
    it('free seats: neither a closed nor an overfull section takes from the others', () => {
        const list = [sec('1T', [[0, 27, 0]]), sec('2T', [[0, 55, 50]]), sec('3T', [[0, 42, 65]]), sec('4T', [[0, 5, 9], [50, null, null]])];
        expect(freeAt(list, 100)).toBe(23);
    });
    it('never had seats, or has some again: not closed', () => {
        const none = sec('1L', [[0, 0, 0]]), again = sec('1L', [[0, 5, 20], [10, 5, 0], [20, 5, 20]]);
        expect([closedWith(none, now(none)), fillWith(none, now(none))]).toEqual([false, 0]);
        expect([closedWith(again, now(again)), fillWith(again, now(again))]).toEqual([false, .25]);
    });
});
