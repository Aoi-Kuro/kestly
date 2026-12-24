// How a seat series becomes a line. The recorder only knows the numbers at each
// download (a snapshot), so a change happened somewhere between the download
// before it and the one that saw it:
// - steps: the new number appears at the download that saw it (what was measured);
// - straight / smooth: it is spread over the time since the download before it,
//   never earlier than a registration opening (nothing changes before one).
// Every style gives the same number of points, all as cubic curves, so a line
// can morph from one style to another.

import type { LineMode, Metric } from './settings';
import type { SectionSeries } from './series';
import { stateAt } from './series';

export type Pt = [number, number];

/** A section's number as drawn: seats taken or free, as a share of its first capacity. */
export const metricOf = (v: { enr: number, cap: number }, cap0: number, metric: Metric) =>
    (metric === 'pct' ? v.enr : Math.max(0, v.cap - v.enr)) / cap0;

/** The last value at or before t in a sorted list, or -Infinity. */
const before = (sorted: readonly number[], t: number) => {
    let lo = 0, hi = sorted.length - 1, out = -Infinity;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid] < t) { out = sorted[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return out;
};

export interface Anchors {
    /** Every download's registrar time, sorted. */
    snaps: readonly number[];
    /** Registration openings, sorted. */
    opens: readonly number[];
}

/**
 * The series as runs of [time, value] points up to `now` (a removed section
 * ends a run). Two points per change: the old value where the change starts,
 * the new one where it was seen. Also for a change this metric doesn't show (more
 * seats leave "% full" as it was), so both metrics have the same points and a
 * line can morph from one to the other.
 */
export const seriesPoints = (s: SectionSeries, now: number, mode: LineMode, metric: Metric, anchors: Anchors): Pt[][] => {
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    let prev: number | null = null;
    for (const c of s.changes) {
        if (c.t > now) break;
        if (c.enr === null || c.cap === null) {
            if (run.length && prev !== null) run.push([c.t, prev]);
            if (run.length) runs.push(run);
            run = [];
            prev = null;
            continue;
        }
        const v = metricOf({ enr: c.enr, cap: c.cap }, s.cap0, metric);
        if (prev === null) {
            run.push([c.t, v]);
        } else {
            let from = c.t;
            if (mode !== 'steps') {
                // Since the download before it, but not before an opening, nor
                // before this line's last point.
                const snap = before(anchors.snaps, c.t), open = before(anchors.opens, c.t + 1);
                from = Math.max(run[run.length - 1][0], Math.min(c.t, Math.max(snap, open)));
                if (!Number.isFinite(from)) from = c.t;
            }
            run.push([from, prev], [c.t, v]);
        }
        prev = v;
    }
    if (run.length && prev !== null) {
        const end = run[run.length - 1][0];
        if (now > end) run.push([now, prev]);
        runs.push(run);
    }
    return runs;
};

/** The value of a run at t, along the straight segments (used to clip it). */
const lerpAt = (run: Pt[], t: number) => {
    for (let i = 1; i < run.length; i++) {
        const [t0, v0] = run[i - 1], [t1, v1] = run[i];
        if (t <= t1) return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
    }
    return run[run.length - 1][1];
};

/** The part of each run inside [from, to]. */
export const clipRuns = (runs: Pt[][], from: number, to: number): Pt[][] => runs.flatMap((run) => {
    if (!run.length || run[run.length - 1][0] < from || run[0][0] > to) return [];
    const inside = run.filter(([t]) => t > from && t < to);
    const out: Pt[] = [];
    if (run[0][0] <= from) out.push([from, lerpAt(run, from)]);
    out.push(...inside);
    if (run[run.length - 1][0] >= to) out.push([to, lerpAt(run, to)]);
    else out.push(run[run.length - 1]);
    return [out];
});

/** Slopes at each point that never overshoot (monotone cubic, Fritsch-Carlson).
 *  A point repeated (a change spread from the line's last point) gets its twin's slope. */
const tangents = (all: Pt[]) => {
    const idx: number[] = [], pts: Pt[] = [];
    for (const p of all) {
        const last = pts[pts.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
        idx.push(pts.length - 1);
    }
    const tan = tangentsOf(pts);
    return idx.map((i) => tan[i]);
};
const tangentsOf = (pts: Pt[]) => {
    const n = pts.length, m: number[] = [];
    for (let i = 0; i < n - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0];
        m.push(dx === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx);
    }
    const tan: number[] = [m[0] ?? 0];
    for (let i = 1; i < n - 1; i++) tan.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
    if (n > 1) tan.push(m[n - 2]);
    for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) { tan[i] = 0; tan[i + 1] = 0; continue; }
        const a = tan[i] / m[i], b = tan[i + 1] / m[i], h = a * a + b * b;
        if (h > 9) { const k = 3 / Math.sqrt(h); tan[i] = k * a * m[i]; tan[i + 1] = k * b * m[i]; }
    }
    return tan;
};

const f = (v: number) => v.toFixed(1);

/** Pixel points as an SVG path: a curve per segment in every style (so styles morph). */
export const linePath = (pts: Pt[], mode: LineMode): string => {
    if (!pts.length) return '';
    let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    if (pts.length === 1) return `${d}L${f(pts[0][0])},${f(pts[0][1])}`;
    const tan = mode === 'smooth' ? tangents(pts) : null;
    for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = (x1 - x0) / 3;
        const c1 = tan ? [x0 + h, y0 + tan[i] * h] : [x0 + (x1 - x0) / 3, y0 + (y1 - y0) / 3];
        const c2 = tan ? [x1 - h, y1 - tan[i + 1] * h] : [x1 - (x1 - x0) / 3, y1 - (y1 - y0) / 3];
        d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(x1)},${f(y1)}`;
    }
    return d;
};

/** Where the drawn line is at pixel x (the crosshair dot sits on the line). */
export const lineYAt = (pts: Pt[], mode: LineMode, x: number): number | null => {
    if (!pts.length || x < pts[0][0] || x > pts[pts.length - 1][0]) return null;
    // At a vertical step, the value after it.
    let i = 0;
    while (i < pts.length - 1 && !(x < pts[i + 1][0])) i++;
    if (i >= pts.length - 1) return pts[pts.length - 1][1];
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const u = (x - x0) / (x1 - x0);
    if (mode !== 'smooth') return y0 + (y1 - y0) * u;
    const tan = tangents(pts), dx = x1 - x0;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    return h00 * y0 + h10 * dx * tan[i] + h01 * y1 + h11 * dx * tan[i + 1];
};

/** The measured value at each download inside [from, to] (the "data points"). */
export const snapPoints = (s: SectionSeries, snaps: readonly number[], from: number, to: number, metric: Metric): Pt[] => {
    const out: Pt[] = [];
    for (const t of snaps) {
        if (t < from) continue;
        if (t > to) break;
        const v = stateAt(s, t);
        if (v) out.push([t, metricOf(v, s.cap0, metric)]);
    }
    return out;
};
