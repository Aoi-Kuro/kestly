import { describe, expect, it } from 'vitest';

import { clipRuns, linePath, lineYAt, seriesPoints } from '../src/tide/lines';
import type { SectionSeries } from '../src/tide/series';

const MIN = 60_000;
// Before registration 10/50; the 11:00 opening; downloads at 10:55, 11:01:30, 11:02.
const T = (m: number) => m * MIN;
const s: SectionSeries = {
    key: 'X|1L', st: '1L', type: 'L', cap0: 50,
    changes: [{ t: T(0), enr: 10, cap: 50 }, { t: T(61.5), enr: 40, cap: 50 }, { t: T(62), enr: 45, cap: 50 }],
};
const anchors = { snaps: [T(0), T(55), T(61.5), T(62)], opens: [T(60)] };

describe('seriesPoints', () => {
    it('steps: a change appears at the download that saw it', () => {
        expect(seriesPoints(s, T(70), 'steps', 'pct', anchors)).toEqual([[
            [T(0), .2], [T(61.5), .2], [T(61.5), .8], [T(62), .8], [T(62), .9], [T(70), .9],
        ]]);
    });
    it('straight / smooth: from the download before, never before an opening', () => {
        const [run] = seriesPoints(s, T(70), 'straight', 'pct', anchors);
        // 10:55 was the download before, but nothing changes before the 11:00 opening.
        expect(run[1]).toEqual([T(60), .2]);
        expect(run[3]).toEqual([T(61.5), .8]);
    });
    it('every style has the same number of points (so they morph)', () => {
        const n = (m: 'steps' | 'smooth' | 'straight') => seriesPoints(s, T(70), m, 'pct', anchors)[0].length;
        expect(n('steps')).toBe(n('smooth'));
        expect(n('straight')).toBe(n('smooth'));
    });
    it('% available: free seats of the first capacity', () => {
        expect(seriesPoints(s, T(70), 'steps', 'avail', anchors)[0].at(-1)).toEqual([T(70), .1]);
        expect(seriesPoints(s, T(70), 'steps', 'avail', anchors)[0][0]).toEqual([T(0), .8]);
    });
    it('a removed section ends its line', () => {
        const r = { ...s, changes: [...s.changes, { t: T(65), enr: null, cap: null }] };
        const runs = seriesPoints(r, T(70), 'steps', 'pct', anchors);
        expect(runs).toHaveLength(1);
        expect(runs[0].at(-1)).toEqual([T(65), .9]);
    });
});

describe('drawing', () => {
    it('clips a run to the view, cutting through a ramp', () => {
        const [run] = seriesPoints(s, T(70), 'straight', 'pct', anchors);
        const [c] = clipRuns([run], T(60.75), T(66));
        expect(c[0][1]).toBeCloseTo(.5);
        expect(c.at(-1)).toEqual([T(66), .9]);
    });
    it('the crosshair sits on the drawn line, and smooth never overshoots', () => {
        const pts: [number, number][] = [[0, 100], [10, 100], [20, 0], [30, 0]];
        expect(lineYAt(pts, 'straight', 15)).toBeCloseTo(50);
        expect(lineYAt(pts, 'smooth', 15)).toBeCloseTo(50);
        for (let x = 0; x <= 30; x++) {
            const y = lineYAt(pts, 'smooth', x)!;
            expect(y).toBeGreaterThanOrEqual(-1e-9);
            expect(y).toBeLessThanOrEqual(100 + 1e-9);
        }
        expect(linePath(pts, 'steps').match(/C/g)).toHaveLength(3);
    });
});

describe('morphing between % full and % available', () => {
    it('gives both the same number of points, also when only the capacity changed', () => {
        const s = {
            key: 'X|1L', st: '1L', type: 'L', cap0: 20,
            changes: [{ t: 10, enr: 5, cap: 20 }, { t: 20, enr: 5, cap: 30 }, { t: 30, enr: 9, cap: 34 }, { t: 40, enr: 12, cap: 34 }],
        };
        const anchors = { snaps: [10, 20, 30, 40, 50], opens: [] };
        for (const mode of ['steps', 'smooth', 'straight'] as const) {
            const [full, free] = (['pct', 'avail'] as const).map((m) => seriesPoints(s, 50, mode, m, anchors).map((r) => r.length));
            expect(full).toEqual(free);
        }
    });
});
