import { describe, expect, it } from 'vitest';

import { stateAt, totalOf } from '../src/tide/series';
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
