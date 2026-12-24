// Tide's charts: the small course sparkline and the section chart.

import React from 'react';

import type { Opening } from './sample';
import { openingTiny } from './sample';
import { clipRuns, linePath, lineYAt, seriesPoints, snapPoints } from './lines';
import type { Anchors, Pt } from './lines';
import { axisTicks, clock, clockSec, day, subScale } from './scale';
import type { TimeScale } from './scale';
import { capChanges, stateAt, totalOf } from './series';
import type { CourseSeries, SectionSeries } from './series';
import { motionOK } from './settings';
import type { LineMode, Metric } from './settings';

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** A path's shape as a CSS property too, so a change of style or axis can morph it (where browsers can). */
const dStyle = (d: string) => ({ d: `path("${d}")` }) as React.CSSProperties;

/**
 * New data drawn in from the left: when `now` moves on, the clip over the lines
 * grows from where the old data ended to the new end.
 */
const useReveal = (now: number, endOf: (t: number) => number) => {
    const rect = React.useRef<SVGRectElement>(null);
    const prev = React.useRef(now);
    const endRef = React.useRef(endOf);
    endRef.current = endOf;
    React.useLayoutEffect(() => {
        const was = prev.current;
        prev.current = now;
        const el = rect.current;
        if (!el || !(now > was) || !motionOK() || !el.animate) return;
        const to = endRef.current(now), from = endRef.current(was);
        if (!(to > 0) || !(from < to)) return;
        el.animate([{ transform: `scaleX(${Math.max(0, from / to)})` }, { transform: 'scaleX(1)' }],
            { duration: 900, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    }, [now]);
    return rect;
};

/**
 * Briefly true from the moment `key` changes: paths morph only then (not while
 * resizing). It turns on in the same render that draws the new shapes: turned on
 * after it, the browser may already have shown them, and they jump.
 */
const useMorph = (key: string) => {
    const [was, setWas] = React.useState(key);
    const [on, setOn] = React.useState(false);
    if (was !== key) { setWas(key); setOn(true); }
    React.useEffect(() => {
        if (!on) return;
        const t = window.setTimeout(() => setOn(false), 650);
        return () => window.clearTimeout(t);
    }, [on, key]);
    return on;
};

/** Kept mounted while it fades out after `on` turns off. */
const usePresence = (on: boolean, ms = 260) => {
    const [mounted, setMounted] = React.useState(on);
    React.useEffect(() => {
        if (on) { setMounted(true); return; }
        const t = window.setTimeout(() => setMounted(false), motionOK() ? ms : 0);
        return () => window.clearTimeout(t);
    }, [on, ms]);
    return { mounted: on || mounted, leaving: !on && mounted };
};

// The course as one series (its sections summed), kept per course.
const totals = new WeakMap<CourseSeries, SectionSeries>();
const courseLine = (c: CourseSeries) => {
    let s = totals.get(c);
    if (!s) { s = { ...totalOf(`${c.abbr}|course`, '', c.sections), cap0: c.cap0 || 1 }; totals.set(c, s); }
    return s;
};

// ── Sparkline: one course's total, as a share of its first capacity ──
interface SparkProps { course: CourseSeries, scale: TimeScale, now: number, line: LineMode, metric: Metric, anchors: Anchors }
export const Spark: React.FC<SparkProps> = ({ course, scale: full, now, line, metric, anchors }) => {
    const W = 200, H = 46;
    // From the start to the latest download: the story so far fills the card
    // (the whole range once it is over). After now nothing is known yet.
    const end = Math.min(1, Math.max(full.x(now), .02));
    const scale = end < 1 ? subScale(full, 0, end) : full;
    const total = courseLine(course);
    const last = Math.min(now, scale.to);
    const runs = React.useMemo(() => clipRuns(seriesPoints(total, now, line, metric, anchors), scale.from, last), [total, now, line, metric, anchors, scale, last]);
    // Capacity, as a share of the first: shown only when it moved (with % full).
    const caps: Pt[] = [];
    if (metric === 'pct') for (const c of total.changes) {
        if (c.t > last || c.cap === null) continue;
        const v = c.cap / total.cap0;
        if (caps.length) caps.push([Math.max(c.t, scale.from), caps[caps.length - 1][1]]);
        caps.push([Math.max(c.t, scale.from), v]);
    }
    if (caps.length) caps.push([last, caps[caps.length - 1][1]]);
    const top = Math.max(1, ...runs.flat().map((p) => p[1]), ...caps.map((p) => p[1]));
    const y = (v: number) => H - 2 - (v / top) * (H - 4);
    const px = (pts: Pt[]): Pt[] => pts.map(([t, v]) => [scale.x(t) * W, y(v)]);
    const capMoved = caps.some((p) => Math.abs(p[1] - 1) > .005);
    const clip = React.useId().replace(/[^a-zA-Z0-9]/g, '');
    const reveal = useReveal(now, (t) => Math.min(1, scale.x(t)) * W + 2);
    const morph = useMorph(`${line}|${metric}`);
    return (
        <svg className={`spark ${morph ? 'is-morph' : ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            <defs><clipPath id={clip}><rect ref={reveal} className="reveal" x={-4} y={-4} width={W + 8} height={H + 8} /></clipPath></defs>
            <line className="spark-full" x1={0} x2={W} y1={0} y2={0} style={{ transform: `translateY(${y(1).toFixed(1)}px)` }} />
            <g clipPath={`url(#${clip})`}>
                {capMoved && <path className="spark-cap" d={linePath(px(caps), 'steps')} />}
                {runs.map((r, i) => {
                    const p = px(r), d = linePath(p, line);
                    return (
                        <g key={i}>
                            <path className="spark-area" d={`${d}L${p[p.length - 1][0].toFixed(1)},${H}L${p[0][0].toFixed(1)},${H}Z`} style={dStyle(`${d}L${p[p.length - 1][0].toFixed(1)},${H}L${p[0][0].toFixed(1)},${H}Z`)} />
                            <path className="spark-line" d={d} style={dStyle(d)} />
                        </g>
                    );
                })}
            </g>
        </svg>
    );
};

// ── Line styles: 8 validated colours, then the same colours in other patterns ──
const DASHES = ['', '7 4', '1.5 3.5', '14 5', '9 4 1.5 4', '1.5 3 1.5 7'];
export interface LineStyle { color: string, dash: string, thick?: boolean }
export const lineStyle = (i: number): LineStyle => ({ color: `var(--s${(i % 8) + 1})`, dash: DASHES[Math.floor(i / 8) % DASHES.length] });

export const Swatch: React.FC<{ style: LineStyle }> = ({ style }) => (
    <svg className="swatch" width="22" height="8" aria-hidden>
        <line x1="2" x2="20" y1="4" y2="4" stroke={style.color} strokeWidth={style.thick ? 3.5 : 2.5} strokeDasharray={style.dash || undefined} strokeLinecap={style.dash ? 'butt' : 'round'} />
    </svg>
);

// ── Section chart ──
export interface Drawn { s: SectionSeries, style: LineStyle }

interface ChartProps {
    lines: Drawn[];
    /** The chosen range (ALL, P1...); dragging zooms inside it, a double click comes back. */
    base: TimeScale;
    /** Changes when another range or type is chosen: only then does a zoom reset (not on an update). */
    viewKey: string;
    opens: Opening[];
    /** The latest download: lines end here. */
    now: number;
    focus: string | null;
    line: LineMode;
    points: boolean;
    /** Show the numbers box at the pointer (the line and dots stay). */
    tips: boolean;
    metric: Metric;
    anchors: Anchors;
}

const M = { l: 42, r: 52, t: 40, b: 28 };
const METRIC_LABEL: Record<Metric, string> = {
    pct: 'Seats taken in each section over time, as a share of its first capacity',
    avail: 'Seats free in each section over time, as a share of its first capacity',
};

export const SectionChart: React.FC<ChartProps> = ({ lines, base, viewKey, opens, now, focus, line, points, tips, metric, anchors }) => {
    const box = React.useRef<HTMLDivElement>(null);
    const [width, setWidth] = React.useState(720);
    const [hover, setHover] = React.useState<number | null>(null);
    const [view, setView] = React.useState<[number, number] | null>(null);
    const [drag, setDrag] = React.useState<[number, number] | null>(null);
    // Double click or double tap, told apart from drags by hand: the browser's
    // dblclick misses clicks whose element changes in between (the crosshair).
    const lastTap = React.useRef({ at: 0, x: 0 });
    React.useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setWidth(el.clientWidth));
        ro.observe(el);
        setWidth(el.clientWidth);
        return () => ro.disconnect();
    }, []);
    // The zoom is kept as times, so an update (which rebuilds the axis) leaves it where it was.
    React.useEffect(() => setView(null), [viewKey]);

    const narrow = width < 560;
    const H = narrow ? 260 : 340;
    const w = width - M.l - (narrow ? 34 : M.r), h = H - M.t - M.b;
    const scale = React.useMemo(() => (view ? subScale(base, Math.max(0, base.x(view[0])), Math.min(1, base.x(view[1]))) : base), [base, view]);
    const X = (t: number) => M.l + scale.x(t) * w;
    const fine = scale.to - scale.from - [...scale.gaps, ...scale.cuts].reduce((n, [a, b]) => n + (scale.t(b) - scale.t(a)), 0) < 3 * 3600_000;
    const last = Math.min(now, scale.to);

    const series = React.useMemo(() => lines.map(({ s, style }) => {
        const runs = clipRuns(seriesPoints(s, now, line, metric, anchors), scale.from, last);
        // The top of the axis leaves room for the capacity line (shown on focus).
        let max = 0;
        for (const r of runs) for (const [, v] of r) max = Math.max(max, v);
        if (metric === 'pct') {
            for (const c of s.changes) {
                if (c.t > last || c.cap === null) continue;
                max = Math.max(max, c.cap / s.cap0);
            }
        }
        return { s, style, runs, max, caps: capChanges(s) };
    }), [lines, now, line, metric, anchors, scale, last]);

    const peak = Math.max(0, ...series.map((x) => x.max));
    const top = Math.max(1, Math.ceil(peak * 4 - 1e-9) / 4);
    const Y = (v: number) => M.t + h - (v / top) * h;
    const yTicks = Array.from({ length: Math.round(top / .25) + 1 }, (_, i) => i * .25).filter((_, i, a) => a.length <= 7 || i % 2 === 0);
    const tickLabel = pct;
    const xTicks = axisTicks(scale, w);
    const allDays = xTicks.every((k) => k.day);
    const px = (pts: Pt[]): Pt[] => pts.map(([t, v]) => [X(t), Y(v)]);
    const drawn = series.map((x) => ({ ...x, px: x.runs.map(px) }));

    // Openings: P1/P2/P3 on the upper row, Y4/Y3/Y2/Y1/ALL below, each shown only where it fits.
    const inView = opens.filter((o) => o.t >= scale.from && o.t <= scale.to);
    const rowP: { x: number, label: string }[] = [];
    const rowY: { x: number, label: string }[] = [];
    for (const o of inView) {
        const x = X(o.t);
        const firstOfRound = !opens.some((p) => p.round === o.round && p.t < o.t);
        if (firstOfRound && (!rowP.length || x - rowP[rowP.length - 1].x > 24)) rowP.push({ x, label: `P${o.round}` });
        const label = openingTiny(o);
        if (!rowY.length || x - rowY[rowY.length - 1].x > 8 + 6.5 * rowY[rowY.length - 1].label.length) rowY.push({ x, label });
    }

    const plotX = (clientX: number) => Math.min(M.l + w, Math.max(M.l, clientX - (box.current?.getBoundingClientRect().left ?? 0)));
    const hoverT = hover === null || drag ? null : scale.t((hover - M.l) / w);
    // At the crosshair: where each line is drawn, and the numbers behind it
    // (marked ≈ where Smooth or Straight spreads a change between two downloads).
    const hoverRows = hoverT === null || hoverT > now || hover === null ? [] : drawn.flatMap((x) => {
        const v = stateAt(x.s, hoverT);
        if (!v) return [];
        const run = x.px.find((r) => r.length && hover >= r[0][0] && hover <= r[r.length - 1][0]);
        const yPx = run ? lineYAt(run, line, hover) : null;
        if (yPx === null) return [];
        const val = (M.t + h - yPx) / h * top;
        const measured = (metric === 'pct' ? v.enr : Math.max(0, v.cap - v.enr)) / x.s.cap0;
        const est = line !== 'steps' && Math.abs(val - measured) > .004;
        const enr = est ? (metric === 'pct' ? val * x.s.cap0 : v.cap - val * x.s.cap0) : v.enr;
        return [{ x, v, y: yPx, enr, est }];
    }).sort((a, b) => b.enr / b.x.s.cap0 - a.enr / a.x.s.cap0);
    const shown = (r: (typeof hoverRows)[number]) => pct((metric === 'pct' ? r.enr : Math.max(0, r.v.cap - r.enr)) / r.x.s.cap0);

    // Direct labels at line ends (where the data stops, not the axis) when there are few lines, nudged apart.
    const ends = drawn.length <= 4 ? drawn.flatMap((x) => {
        const p = x.px[x.px.length - 1]?.at(-1);
        return p && !(x.s.removedAt && x.s.removedAt <= scale.to) ? [{ key: x.s.key, st: x.s.st, x: p[0], y: p[1] }] : [];
    }).sort((a, b) => a.y - b.y) : [];
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    // Labels pushed below the plot (several lines ending at 0%) go back up, still 13 px apart.
    const floor = M.t + h;
    for (let i = ends.length - 1; i >= 0; i--) {
        const limit = i === ends.length - 1 ? floor : ends[i + 1].y - 13;
        if (ends[i].y > limit) ends[i].y = limit;
    }
    // Drawn in a fixed order: an element moved among its siblings loses its glide.
    ends.sort((a, b) => a.key.localeCompare(b.key));

    // Data points: the measured numbers at each download, thinned where they crowd.
    const pts = usePresence(points);
    const marks = pts.mounted ? drawn.map((x) => {
        const out: Pt[] = [];
        for (const p of px(snapPoints(x.s, anchors.snaps, scale.from, last, metric))) {
            const q = out[out.length - 1];
            if (!q || p[0] - q[0] >= 4 || Math.abs(p[1] - q[1]) >= 3) out.push(p);
        }
        return { key: x.s.key, style: x.style, d: out.map(([a, b]) => `M${(a - 2.5).toFixed(1)},${(b - 2.5).toFixed(1)}l5,5m0,-5l-5,5`).join('') };
    }) : [];

    const faded = (key: string) => focus !== null && focus !== key;
    const zoomTo = (a: number, b: number) => {
        const [u0, u1] = [Math.min(a, b), Math.max(a, b)].map((px) => (px - M.l) / w);
        setView([scale.t(u0), scale.t(u1)]);
    };

    const clip = React.useId().replace(/[^a-zA-Z0-9]/g, '');
    const reveal = useReveal(now, (t) => X(Math.min(t, scale.to)) + 8);
    const morph = useMorph(`${line}|${metric}`);

    return (
        <div className={`chart ${morph ? 'is-morph' : ''}`} ref={box}>
            <svg width={width} height={H} role="img" aria-label={METRIC_LABEL[metric]}
                onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
                    const x = plotX(e.clientX);
                    setDrag([x, x]);
                }}
                onPointerMove={(e) => {
                    const x = plotX(e.clientX);
                    setHover(x);
                    if (drag) setDrag([drag[0], x]);
                }}
                onPointerUp={(e) => {
                    if (drag && Math.abs(drag[1] - drag[0]) > 8) {
                        zoomTo(drag[0], drag[1]);
                    } else {
                        const x = plotX(e.clientX), at = performance.now();
                        if (at - lastTap.current.at < 400 && Math.abs(x - lastTap.current.x) < 30) {
                            setView(null);
                            lastTap.current.at = 0;
                        } else {
                            lastTap.current = { at, x };
                        }
                    }
                    setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onPointerLeave={() => { if (!drag) setHover(null); }}>
                <defs><clipPath id={clip}><rect ref={reveal} className="reveal" x={0} y={0} width={X(last) + 8} height={H} /></clipPath></defs>
                {/* Nights only where few are shown: over weeks they become stripes. */}
                {scale.gaps.length <= 6 && scale.gaps.map(([a, b]) => <rect key={a} className="night" x={M.l + a * w} width={Math.max(1, (b - a) * w)} y={M.t} height={h} />)}
                <g key={metric} className="y-ticks">
                    {yTicks.map((v) => (
                        <g key={v}>
                            <line className={metric === 'pct' && v === 1 ? 'grid-full' : 'grid'} x1={M.l} x2={M.l + w} y1={Y(v)} y2={Y(v)} />
                            <text className="tick" x={M.l - 8} y={Y(v) + 4} textAnchor="end">{tickLabel(v)}</text>
                        </g>
                    ))}
                </g>
                {inView.map((o) => <line key={o.t} className="opening" x1={X(o.t)} x2={X(o.t)} y1={M.t - 4} y2={M.t + h} />)}
                {rowP.map((p) => <text key={`p${p.x}`} className="opening-p" x={p.x} y={M.t - 22}>{p.label}</text>)}
                {rowY.map((p) => <text key={`y${p.x}`} className="opening-y" x={p.x} y={M.t - 8}>{p.label}</text>)}
                <line className="axis" x1={M.l} x2={M.l + w} y1={M.t + h} y2={M.t + h} />
                {/* Cut-out quiet weeks: a plain band, and // across the axis. */}
                {scale.cuts.map(([a, b]) => {
                    const x0 = M.l + a * w, x1 = M.l + b * w, mid = (x0 + x1) / 2;
                    return (
                        <g key={`cut${a}`} className="cut">
                            <rect x={x0} width={Math.max(2, x1 - x0)} y={M.t} height={h + 1} />
                            <rect className="cut-gap" x={mid - 5} width={10} y={M.t + h - 6} height={12} />
                            <path d={`M${mid - 6},${M.t + h + 5}l5,-10M${mid + 1},${M.t + h + 5}l5,-10`} />
                        </g>
                    );
                })}
                {xTicks.map((t) => (
                    <text key={`${t.t}${t.label}`} className={`tick ${t.day && !allDays ? 'tick-day' : ''}`} x={X(t.t)} y={M.t + h + 18}
                        textAnchor={t.day && !allDays ? 'start' : 'middle'}>{t.label}</text>
                ))}

                <g clipPath={`url(#${clip})`}>
                    {drawn.map(({ s, style, px: runs, caps }) => {
                        const on = focus === s.key;
                        const first = runs[0]?.[0];
                        const end = runs[runs.length - 1]?.at(-1);
                        // Capacity on focus: stepped, from its first change (with % full).
                        const capPts: Pt[] = [];
                        if (on && caps.length && metric === 'pct') {
                            for (const c of s.changes) {
                                if (c.t < caps[0].t - 1 || c.t > last || c.cap === null) continue;
                                const v = c.cap / s.cap0;
                                const t = Math.max(c.t, scale.from);
                                if (capPts.length) capPts.push([X(t), capPts[capPts.length - 1][1]]);
                                capPts.push([X(t), Y(v)]);
                            }
                            if (capPts.length) capPts.push([X(last), capPts[capPts.length - 1][1]]);
                        }
                        return (
                            <g key={s.key} className={`sline ${style.thick ? 'is-total' : ''} ${faded(s.key) ? 'is-faded' : ''} ${on ? 'is-focus' : ''}`} style={{ '--c': style.color } as React.CSSProperties}>
                                {capPts.length > 1 && <path className="cap-line" d={linePath(capPts, 'steps')} />}
                                {runs.map((r, i) => {
                                    const d = linePath(r, line);
                                    return <path key={i} className="line" strokeDasharray={style.dash || undefined} d={d} style={dStyle(d)} />;
                                })}
                                {on && metric === 'pct' && caps.filter((c) => c.t >= scale.from && c.t <= scale.to).map((c) => (
                                    <circle key={c.t} className="cap-dot" cx={X(c.t)} cy={Y(c.to / s.cap0)} r={3.5} />
                                ))}
                                {s.addedAt && first && s.addedAt >= scale.from && <circle className="ring" cx={first[0]} cy={first[1]} r={4.5} />}
                                {s.removedAt && end && s.removedAt <= scale.to && s.removedAt >= scale.from && (
                                    <path className="cross" d={`M${X(s.removedAt) - 4},${end[1] - 4}l8,8m0,-8l-8,8`} />
                                )}
                            </g>
                        );
                    })}
                    {pts.mounted && (
                        <g key={metric} className={`snap-marks ${pts.leaving ? 'is-leaving' : ''}`}>
                            {marks.map((m) => (
                                <path key={m.key} className={`snap-mark ${faded(m.key) ? 'is-faded' : ''}`} d={m.d} style={{ '--c': m.style.color } as React.CSSProperties} />
                            ))}
                        </g>
                    )}
                </g>

                {ends.map((e) => (
                    <text key={e.key} className={`end-label ${faded(e.key) ? 'is-faded' : ''}`} x={0} y={0}
                        style={{ transform: `translate(${(Math.min(e.x, M.l + w) + 8).toFixed(1)}px, ${(e.y + 4).toFixed(1)}px)` }}>{e.st}</text>
                ))}

                {drag && <rect className="zoom-sel" x={Math.min(...drag)} width={Math.abs(drag[1] - drag[0])} y={M.t} height={h} />}
                {hoverT !== null && hover !== null && (
                    <g className="crosshair">
                        <line x1={hover} x2={hover} y1={M.t} y2={M.t + h} />
                        {hoverRows.map((r) => (
                            <circle key={r.x.s.key} cx={hover} cy={r.y} r={3.5} style={{ '--c': r.x.style.color } as React.CSSProperties} />
                        ))}
                    </g>
                )}
            </svg>
            {tips && hoverT !== null && hover !== null && (
                <div className="tip" style={{ left: hover + 14 + 200 > width ? hover - 214 : hover + 14, top: M.t }}>
                    <div className="tip-time">{day(hoverT)}, {fine ? clockSec(hoverT) : clock(hoverT)}</div>
                    {hoverRows.slice(0, 12).map((r) => (
                        <div key={r.x.s.key} className="tip-row">
                            <Swatch style={r.x.style} />
                            <span className="tip-st">{r.x.s.st}</span>
                            <span className="tip-num">{r.est ? '≈' : ''}{metric === 'pct' ? Math.round(r.enr) : Math.max(0, r.v.cap - Math.round(r.enr))}/{r.v.cap}{metric === 'avail' ? ' free' : ''}</span>
                            <b>{r.est ? '≈' : ''}{shown(r)}</b>
                        </div>
                    ))}
                    {hoverRows.length > 12 && <div className="tip-more">+{hoverRows.length - 12}</div>}
                    {hoverRows.some((r) => r.est) && <div className="tip-more">≈ between two downloads</div>}
                </div>
            )}
        </div>
    );
};
