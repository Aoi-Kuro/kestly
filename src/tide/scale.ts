// Time axes for Tide: registration days at full width, nights squeezed into a
// narrow gap, and a week or more without any change cut out (drawn as //), so
// a month of registration fits one chart.

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const ALMATY = 5 * HOUR;

/** "2026-12-22 09:00" in Almaty time -> epoch ms. */
export const almaty = (s: string) => Date.parse(`${s.replace(' ', 'T')}:00+05:00`);

/** A piecewise-linear map from time to 0..1, through (time, position) breakpoints. */
export interface TimeScale {
    from: number;
    to: number;
    x: (t: number) => number;
    t: (x: number) => number;
    /** Night gaps, as [start, end] in 0..1. */
    gaps: [number, number][];
    /** Quiet stretches cut out of the axis, as [start, end] in 0..1, drawn as //. */
    cuts: [number, number][];
}

const piecewise = (points: [number, number][]): ((v: number) => number) => (v) => {
    if (v <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
        const [a, pa] = points[i - 1];
        const [b, pb] = points[i];
        if (v <= b) return pa + ((v - a) / (b - a || 1)) * (pb - pa);
    }
    return points[points.length - 1][1];
};

const build = (breaks: [number, number][], gaps: [number, number][], cuts: [number, number][] = []): TimeScale => {
    const inverse = breaks.map(([t, x]) => [x, t] as [number, number]);
    return { from: breaks[0][0], to: breaks[breaks.length - 1][0], x: piecewise(breaks), t: piecewise(inverse), gaps, cuts };
};

/** A plain linear axis. */
export const linear = (from: number, to: number) => build([[from, 0], [to, 1]], []);

/** Width of a cut, in days. */
const CUT_WIDTH = 0.5;

/**
 * Days from dayStart to dayEnd (Almaty hours) at full weight; the night
 * between them takes `night` of one day's width. cuts (from quietCuts: each
 * from a 22:00 to an 08:00) shrink to CUT_WIDTH.
 */
export const daysScale = (days: string[], dayStart = 8, dayEnd = 22, night = 0.07, cuts: [number, number][] = []): TimeScale => {
    type Seg = { a: number, b: number, w: number, kind: 'day' | 'night' | 'cut' };
    let segs: Seg[] = [];
    days.forEach((d, i) => {
        const a = almaty(`${d} 00:00`) + dayStart * HOUR, b = almaty(`${d} 00:00`) + dayEnd * HOUR;
        segs.push({ a, b, w: 1, kind: 'day' });
        if (i < days.length - 1) segs.push({ a: b, b: almaty(`${days[i + 1]} 00:00`) + dayStart * HOUR, w: night, kind: 'night' });
    });
    for (const [c0, c1] of cuts) {
        segs = segs.filter((g) => g.a < c0 || g.b > c1);
        segs.push({ a: c0, b: c1, w: CUT_WIDTH, kind: 'cut' });
    }
    segs.sort((x, y) => x.a - y.a);
    const total = segs.reduce((n, g) => n + g.w, 0);
    const breaks: [number, number][] = [];
    const gaps: [number, number][] = [];
    const cutsU: [number, number][] = [];
    let u = 0;
    for (const g of segs) {
        if (!breaks.length) breaks.push([g.a, 0]);
        const u0 = u / total;
        u += g.w;
        breaks.push([g.b, u / total]);
        if (g.kind === 'night') gaps.push([u0, u / total]);
        if (g.kind === 'cut') cutsU.push([u0, u / total]);
    }
    return build(breaks, gaps, cutsU);
};

/** 22:00 Almaty at or after t. */
const eveningFrom = (t: number) => { const e = morning(t) + 14 * HOUR; return e >= t ? e : e + DAY; };
/** 08:00 Almaty at or before t. */
const morningUntil = (t: number) => { const m = morning(t); return m <= t ? m : m - DAY; };

/**
 * Stretches of at least minDays with no change, to cut out of the axis. Each
 * keeps a day of margin after the change before it and before the change
 * after it (end counts as a change), and runs from a 22:00 to an 08:00.
 */
export const quietCuts = (changes: number[], start: number, end: number, minDays = 7): [number, number][] => {
    const ts = [start, ...changes.filter((t) => t > start && t < end), end].sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let i = 1; i < ts.length; i++) {
        const a = ts[i - 1], b = ts[i];
        if (b - a < minDays * DAY) continue;
        const c0 = eveningFrom(a + DAY), c1 = morningUntil(b - DAY);
        if (c1 - c0 >= DAY) out.push([c0, c1]);
    }
    return out;
};

// ── Almaty clock ──
const local = (ms: number) => new Date(ms + ALMATY);
/** 08:00 Almaty of the day ms falls in. */
function morning(ms: number) { const d = local(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8) - ALMATY; }
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const clock = (ms: number) => { const d = local(ms); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
export const clockSec = (ms: number) => `${clock(ms)}:${String(local(ms).getUTCSeconds()).padStart(2, '0')}`;
export const day = (ms: number) => { const d = local(ms); return `${MO[d.getUTCMonth()]} ${d.getUTCDate()}`; };
export const hourOf = (ms: number) => local(ms).getUTCHours() + local(ms).getUTCMinutes() / 60;

const clip = (list: [number, number][], u0: number, u1: number): [number, number][] =>
    list.filter(([a, b]) => b > u0 && a < u1).map(([a, b]) => [(Math.max(a, u0) - u0) / (u1 - u0 || 1), (Math.min(b, u1) - u0) / (u1 - u0 || 1)]);

/** Part of a scale, from position u0 to u1 of it, stretched to 0..1 (nights stay squeezed). */
export const subScale = (s: TimeScale, u0: number, u1: number): TimeScale => {
    const w = u1 - u0 || 1;
    return {
        from: s.t(u0),
        to: s.t(u1),
        x: (t) => (s.x(t) - u0) / w,
        t: (x) => s.t(u0 + x * w),
        gaps: clip(s.gaps, u0, u1),
        cuts: clip(s.cuts, u0, u1),
    };
};

export interface Tick { t: number, label: string, day?: boolean }

const MD = (ms: number) => { const d = local(ms); return `${MO[d.getUTCMonth()]} ${d.getUTCDate()}`; };

/**
 * Axis labels. Over several days: one label per day (thinned to fit). Over a
 * day or less: hours (minutes when zoomed in), with the date after each night.
 */
export const axisTicks = (s: TimeScale, widthPx: number): Tick[] => {
    const hidden = [...s.gaps, ...s.cuts];
    const visible = (s.to - s.from) - hidden.reduce((n, [a, b]) => n + (s.t(b) - s.t(a)), 0);
    const inCut = (t: number) => s.cuts.some(([a, b]) => s.x(t) > a + 1e-6 && s.x(t) < b - 1e-6);
    const days: number[] = [];
    for (let t = morning(s.from); t <= s.to; t += DAY) if (t >= s.from && !inCut(t)) days.push(t);
    if (visible > 2.2 * 14 * HOUR) {
        // One label per day, keeping those after a cut, the rest thinned to fit.
        const out: Tick[] = [];
        let last = -Infinity;
        for (const t of days) {
            const x = s.x(t) * widthPx;
            const afterCut = s.cuts.some(([, b]) => Math.abs(s.x(t) - b) < 1e-6);
            if (x - last >= 56 || (afterCut && x - last >= 40)) { out.push({ t, label: MD(t), day: true }); last = x; }
        }
        return out;
    }
    const steps = [60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000, 30 * 60_000, HOUR, 2 * HOUR, 3 * HOUR];
    const want = Math.max(2, Math.floor(widthPx / 70));
    const step = steps.find((st) => visible / st <= want) ?? 6 * HOUR;
    const out: Tick[] = [];
    const dayLabels = s.gaps.map(([, b]) => s.t(b));
    const first = Math.ceil((s.from + ALMATY) / step) * step - ALMATY;
    for (let t = first; t <= s.to; t += step) {
        const x = s.x(t);
        if (hidden.some(([a, b]) => x > a + 1e-6 && x < b + 0.02)) continue;
        out.push({ t, label: step < HOUR ? clock(t) : String(local(t).getUTCHours()) });
    }
    return [...out, ...dayLabels.map((t) => ({ t, label: MD(t), day: true }))];
};

/**
 * A smooth SVG path through points that never overshoots them (monotone cubic,
 * Fritsch-Carlson), like the house style's PCHIP curves.
 */
export const smoothPath = (pts: [number, number][]): string => {
    const n = pts.length;
    if (n === 0) return '';
    if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
    const dx: number[] = [], m: number[] = [];
    for (let i = 0; i < n - 1; i++) {
        dx.push(pts[i + 1][0] - pts[i][0]);
        m.push(dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i]);
    }
    const tan: number[] = [m[0]];
    for (let i = 1; i < n - 1; i++) tan.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
    tan.push(m[n - 2]);
    for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) { tan[i] = 0; tan[i + 1] = 0; continue; }
        const a = tan[i] / m[i], b = tan[i + 1] / m[i], h = a * a + b * b;
        if (h > 9) { const k = 3 / Math.sqrt(h); tan[i] = k * a * m[i]; tan[i + 1] = k * b * m[i]; }
    }
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
        const h = dx[i] / 3;
        d += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + tan[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - tan[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
    }
    return d;
};

/** Real minus sign and explicit plus, as in the house style. */
export const signed = (n: number, digits = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`;
