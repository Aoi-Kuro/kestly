import { describe, expect, it } from 'vitest';

import type { Course } from '../src/lib/data';
import { courseSteps, statScale, totals } from '../src/stats/compute';
import { duration, pct } from '../src/stats/format';
import { mergeRows, packRows, parseRows, settledId } from '../src/lib/seatHistory';
import { sourceOf } from '../src/stats/history';
import type { Source } from '../src/stats/history';
import type { CourseSeries } from '../src/tide/series';

const course = (sections: [string, string, [number, number | null, number | null][]][]): CourseSeries => ({
    abbr: 'X', title: '', cap0: 0,
    sections: sections.map(([st, type, ch]) => ({ key: `X|${st}`, st, type, cap0: 0, changes: ch.map(([t, enr, cap]) => ({ t, enr, cap })) })),
});

describe('courseSteps', () => {
    it('counts a student once across lecture and lab, and the smaller of the two as places', () => {
        const c = course([['1L', 'L', [[0, 0, 50], [10, 30, 50]]], ['1Lb', 'Lb', [[0, 0, 20], [10, 15, 20]]], ['2Lb', 'Lb', [[0, 0, 20], [10, 15, 20]]]]);
        expect(courseSteps(c)).toEqual([{ t: 0, enr: 0, places: 40 }, { t: 10, enr: 30, places: 40 }]);
    });
    it('keeps the students of a closed section, whose places are theirs', () => {
        // The whole course closed: nobody left it, and it is full.
        expect(courseSteps(course([['1L', 'L', [[0, 5, 7], [10, 5, 0]]]]))).toEqual([{ t: 0, enr: 5, places: 7 }, { t: 10, enr: 5, places: 5 }]);
        // One of two: the other's free seats still count.
        expect(courseSteps(course([['1T', 'T', [[0, 20, 60], [10, 20, 0]]], ['2T', 'T', [[0, 30, 60]]]])).at(-1)).toEqual({ t: 10, enr: 50, places: 80 });
    });
    it('leaves out sections without places and those removed', () => {
        const c = course([['1L', 'L', [[0, 5, 10], [20, null, null]]], ['1R', 'R', [[0, 0, 0]]]]);
        expect(courseSteps(c)).toEqual([{ t: 0, enr: 5, places: 10 }, { t: 20, enr: 0, places: 0 }]);
    });
});

describe('totals', () => {
    const a = courseSteps(course([['1L', 'L', [[0, 2, 10], [100, 8, 10], [200, 6, 10], [300, 10, 10]]]]));
    const b = courseSteps(course([['1L', 'L', [[0, 0, 10], [200, 4, 10]]]]));
    const tot = totals([a, b], [100, 200, 300], 50, [90]);
    it('adds the courses up at any moment', () => {
        expect(tot.at(50)).toEqual({ enr: 2, places: 20, full: 0, courses: 2 });
        expect(tot.at(250)).toEqual({ enr: 10, places: 20, full: 0, courses: 2 });
        expect(tot.at(300)).toEqual({ enr: 14, places: 20, full: 1, courses: 2 });
    });
    it('keeps places taken and given up apart, course by course', () => {
        expect(tot.moves).toEqual([{ t: 100, up: 6, down: 0 }, { t: 200, up: 4, down: 2 }, { t: 300, up: 4, down: 0 }]);
    });
    it('spreads a change since the reading before, never to before an opening', () => {
        expect(tot.enrAt(90)).toBe(2);
        expect(tot.enrAt(95)).toBe(5);
        expect(tot.enrAt(100)).toBe(8);
    });
});

describe('parseRows', () => {
    it('reads the CSV, also a removed section and a row without the registrar\'s time', () => {
        const csv = 'id,section,enr,cap,generated_at\n7,ANT 214/SOC 214|1S,3,27,2026-12-22 04:00:10+00\n8,"X, Y|2L",,,2026-12-22 04:05:02+00\n9,Z|1L,1,5,\n';
        const t = Date.parse('2026-12-22T09:00:10+05:00'), u = Date.parse('2026-12-22T09:05:02+05:00');
        expect(parseRows(csv)).toEqual([
            { id: 7, section: 'ANT 214/SOC 214|1S', enr: 3, cap: 27, t },
            { id: 8, section: 'X, Y|2L', enr: null, cap: null, t: u },
            { id: 9, section: 'Z|1L', enr: 1, cap: 5, t: u },
        ]);
    });
});

describe('kept between visits', () => {
    const MIN = 60_000, T0 = Date.parse('2026-12-22T09:00:00+05:00');
    const row = (id: number, min: number, enr: number | null = id) => ({ id, section: 'ANT 214/SOC 214|1S', enr, cap: enr === null ? null : 30, t: T0 + min * MIN });
    it('writes the rows as they are read', () => {
        const rows = [row(1, 0), row(2, 5, null), row(3, 6, 0)];
        expect(parseRows(packRows(rows))).toEqual(rows);
    });
    it('reads the last 15 minutes again, also when ids and times are out of order', () => {
        expect(settledId([row(1, 0), row(2, 10), row(3, 30), row(4, 31)])).toBe(2);
        // Row 3 came from a download that started earlier but is stored after row 2's.
        expect(settledId([row(1, 0), row(2, 30), row(3, 10), row(4, 31)])).toBe(1);
        expect(settledId([row(1, 0), row(2, 1)])).toBe(0);
        expect(settledId([])).toBe(0);
    });
    it('puts old and new together, each change once', () => {
        expect(mergeRows([row(1, 0), row(3, 2)], [row(3, 2, 9), row(2, 1), row(4, 3)]).map((r) => [r.id, r.enr])).toEqual([[1, 1], [2, 2], [3, 9], [4, 4]]);
    });
});

describe('sourceOf', () => {
    const tl = { start: 100, end: 900, days: [], rounds: [], opens: [] };
    const course = { abbr: 'X' } as Course;
    const last = (s: Source) => s.get(course).sections[0].changes.at(-1);
    const rows = [{ id: 1, section: 'X|1L', enr: 4, cap: 10, t: 200 }];
    it('ends at the numbers right now, also when the recorder missed a change', () => {
        const s = sourceOf(tl, { 'X|1L': [0, 10] }, rows, { 'X|1L': [5, 10] }, 300, [], true);
        expect(s.get(course).sections[0].changes).toEqual([{ t: 99, enr: 0, cap: 10 }, { t: 200, enr: 4, cap: 10 }, { t: 300, enr: 5, cap: 10 }]);
    });
    it('trusts rows newer than the places file', () => {
        expect(last(sourceOf(tl, { 'X|1L': [0, 10] }, rows, { 'X|1L': [2, 10] }, 150, [], true))).toEqual({ t: 200, enr: 4, cap: 10 });
    });
});

describe('statScale', () => {
    it('runs from 0 to 1 over the time that has passed, and back', () => {
        const end = Date.parse('2026-12-24T16:00:00+05:00');
        const s = statScale(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'], new Set(['2026-12-22', '2026-12-23', '2026-12-24']), end);
        expect(s.x(Date.parse('2026-12-22T08:00:00+05:00'))).toBe(0);
        expect(s.x(end)).toBeCloseTo(1);
        const t = Date.parse('2026-12-23T11:00:00+05:00');
        expect(Math.abs(s.t(s.x(t)) - t)).toBeLessThan(1000);
    });
});

describe('format', () => {
    it('never rounds to a false 0% or 100%', () => {
        expect([pct(.713), pct(.002), pct(.998), pct(0), pct(1), pct(.9996, 1)]).toEqual(['71%', '<1%', '>99%', '0%', '100%', '>99.9%']);
    });
    it('writes durations', () => {
        expect([duration(10_000), duration(84_000), duration(660_000), duration(7_500_000), duration(97_200_000)]).toEqual(['10 s', '1.4 min', '11 min', '2 h 5 min', '1 d 3 h']);
    });
});
