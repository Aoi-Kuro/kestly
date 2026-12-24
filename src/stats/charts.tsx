// The drawings of /stats. A colour means one thing on the whole page: places
// taken, full, or a year of study (palette.css).

import React from 'react';

import { openingTiny } from '../tide/sample';
import { clock, day, smoothPath } from '../tide/scale';
import { whoOf, WINDOW } from './compute';
import type { CourseNow, StatsData, Wave } from './compute';
import { compact, duration, num, pct } from './format';

/** The box's width, so drawings are laid out in real pixels and text never stretches. */
const useWidth = () => {
    const ref = React.useRef<HTMLDivElement>(null);
    const [w, setW] = React.useState(0);
    React.useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(() => setW(el.clientWidth));
        ro.observe(el);
        setW(el.clientWidth);
        return () => ro.disconnect();
    }, []);
    return [ref, w] as const;
};

// ── Places taken and full courses, over the whole registration ──
const SAMPLES = 420;
export const FillCurve: React.FC<{ s: StatsData }> = ({ s }) => {
    const [box, W] = useWidth();
    const [hover, setHover] = React.useState<number | null>(null);
    const H = W < 620 ? 220 : 320, L = 36, R = 6, T = 10, B = 40;
    const iw = Math.max(1, W - L - R), ih = H - T - B;
    // The same x positions for every level, so the lines morph from one to another.
    const pts = React.useMemo(() => {
        const us = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
        for (const o of s.opens) us.push(s.scale.x(o.t - 1), s.scale.x(o.t + 60_000), s.scale.x(o.t + 180_000), s.scale.x(o.t + 300_000));
        return us.sort((a, b) => a - b).map((u) => {
            const v = s.tot.at(s.scale.t(u));
            return { u, taken: v.places ? v.enr / v.places : 0, full: v.courses ? v.full / v.courses : 0 };
        });
    }, [s]);
    const x = (u: number) => L + u * iw, y = (v: number) => T + (1 - Math.min(1, v)) * ih;
    const path = (f: (p: typeof pts[number]) => number) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.u).toFixed(1)},${y(f(p)).toFixed(1)}`).join('');
    const line = path((p) => p.taken);
    const at = hover === null || !s.history ? null : (() => {
        const t = s.scale.t(hover), v = s.tot.at(t);
        return { t, taken: v.places ? v.enr / v.places : 0, full: v.courses ? v.full / v.courses : 0 };
    })();
    const move = (e: React.PointerEvent) => {
        const r = e.currentTarget.getBoundingClientRect();
        setHover(Math.max(0, Math.min(1, (e.clientX - r.left - L) / iw)));
    };
    let lastLabel = -Infinity;
    return (
        <div className="st-plot" ref={box} style={{ height: H }}>
            {W > 0 && (
                <svg width={W} height={H} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)} role="img" aria-label={`Places taken over the registration, ${pct(s.taken)} at the end; courses full, ${pct(s.fullShare)}`}>
                    {[0, .25, .5, .75, 1].map((v) => (
                        <g key={v}>
                            <line className="st-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
                            <text className="st-tick" x={L - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text>
                        </g>
                    ))}
                    {s.opens.map((o, i) => {
                        const px = x(s.scale.x(o.t));
                        const first = i === 0 || s.opens[i - 1].round !== o.round;
                        const label = first || px - lastLabel > 24;
                        if (label) lastLabel = px;
                        return (
                            <g key={o.t}>
                                <line className="st-open" x1={px} x2={px} y1={T} y2={T + ih} />
                                <circle className={`st-who is-${whoOf(o)}`} cx={px} cy={T + ih} r={W >= 620 ? 4 : 2.5} />
                                {W >= 620 && label && <text className="st-tick" x={px} y={T + ih + 16} textAnchor="middle">{openingTiny(o) === 'ALL' ? 'All' : openingTiny(o)}</text>}
                                {first && <text className="st-round" x={px} y={T + ih + (W >= 620 ? 34 : 18)} textAnchor={W >= 620 ? 'middle' : 'start'}>{W >= 620 ? `Round ${o.round}` : `R${o.round}`}</text>}
                            </g>
                        );
                    })}
                    {s.history && <g className="st-draw">
                    <path className="st-area" d={`${line}L${x(1)},${y(0)}L${x(0)},${y(0)}Z`} />
                    <path className="st-line" d={line} />
                    <path className="st-line is-full" d={path((p) => p.full)} />
                    </g>}
                    {at && hover !== null && (
                        <g className="st-cross">
                            <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + ih} />
                            <circle cx={x(hover)} cy={y(at.taken)} r={4} />
                            <circle className="is-full" cx={x(hover)} cy={y(at.full)} r={4} />
                        </g>
                    )}
                </svg>
            )}
            {at && hover !== null && (
                <div className="st-tip" style={{ left: Math.min(Math.max(x(hover) + (hover > .6 ? -176 : 14), 0), W - 164), top: T + 6 }}>
                    <div className="muted">{day(at.t)}, {clock(at.t)}</div>
                    <div><i className="st-key" />Places taken<b>{pct(at.taken, 1)}</b></div>
                    <div><i className="st-key is-full" />Courses full<b>{pct(at.full, 1)}</b></div>
                </div>
            )}
        </div>
    );
};

// ── Rounds: each one's share, and who it came from ──
export const Rounds: React.FC<{ s: StatsData }> = ({ s }) => (
    <div className="st-rounds">
        {s.rounds.filter((r) => r.n > 0).map((r) => {
            const parts = r.waves.filter((w) => w.n > 0);
            return (
                <div key={r.key} className="st-round-row">
                    <div className="st-round-num">
                        <b>{pct(r.share)}</b>
                        <span>{r.label}<small>{num(r.n)} enrolments</small></span>
                        <div className="st-track"><span style={{ width: pct(r.share, 1) }} /></div>
                    </div>
                    <div className="st-bar">
                        {parts.map((w) => (
                            <div key={w.key} className="st-part" style={{ flexGrow: Math.max(w.share, .001) }} title={`${w.title}: ${num(w.n)} enrolments, ${pct(w.share)} of the round`}>
                                <i className={`st-who is-${w.who}`} />
                                {w.share > .035 && <span className={w.share < .15 ? 'is-tight' : ''}><b>{pct(w.share)}</b> {w.label}</span>}
                            </div>
                        ))}
                    </div>
                </div>
            );
        })}
    </div>
);

// ── The first minutes after each opening ──
export const Waves: React.FC<{ waves: Wave[] }> = ({ waves }) => {
    const [box, W] = useWidth();
    const [on, setOn] = React.useState<number | null>(null);
    const H = W < 460 ? 220 : 280, L = 36, R = 10, T = 10, B = 26;
    const x = (m: number) => L + (m / WINDOW) * (W - L - R), y = (v: number) => T + (1 - Math.min(1, v)) * (H - T - B);
    return (
        <div className="st-waves">
            <div className="st-plot" ref={box} style={{ height: H }}>
                {W > 0 && (
                    <svg width={W} height={H} role="img" aria-label="Share of the first hour's enrolments by minute after each opening">
                        {[0, .25, .5, .75, 1].map((v) => (
                            <g key={v}>
                                <line className="st-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
                                <text className="st-tick" x={L - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text>
                            </g>
                        ))}
                        {[0, 5, 10, 15, 20].map((m) => <text key={m} className="st-tick" x={x(m)} y={H - 6} textAnchor={m === WINDOW ? 'end' : 'middle'}>{m ? `${m} min` : '0'}</text>)}
                        {waves.map((w, i) => (
                            <g key={w.o.t} className={`st-wave st-who is-${whoOf(w.o)} ${on !== null && on !== i ? 'is-faded' : ''}`}>
                                <path d={smoothPath(w.points.map(([m, v]) => [x(m), y(v)]))} />
                                {w.points.slice(1).map(([m, v]) => <circle key={m} cx={x(m)} cy={y(v)} r={2.4} />)}
                            </g>
                        ))}
                    </svg>
                )}
            </div>
            <table className="st-table">
                <thead><tr><th>Opening</th><th>Half</th><th>90%</th></tr></thead>
                <tbody onPointerLeave={() => setOn(null)}>
                    {waves.map((w, i) => (
                        <tr key={w.o.t} onPointerEnter={() => setOn(i)}>
                            <th><i className={`st-dot st-who is-${whoOf(w.o)}`} />{w.label}</th><td>{duration(w.half * 60_000)}</td><td>{duration(w.most * 60_000)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

// ── Every course as a square, the fullest first ──
const bandOf = (x: CourseNow) => (x.full ? 'full' : x.fill >= .9 ? 'high' : x.fill >= .5 ? 'mid' : x.fill > 0 ? 'low' : 'none');
export const Mosaic: React.FC<{ s: StatsData }> = ({ s }) => {
    const [on, setOn] = React.useState<CourseNow | null>(null);
    const pick = (e: React.PointerEvent) => {
        const i = (e.target as HTMLElement).dataset.i;
        if (i !== undefined) setOn(s.courses[Number(i)] ?? null);
    };
    const { bands } = s;
    return (
        <>
            <div className="st-bands">
                {([['full', 'full', bands.full], ['high', '90–99% taken', bands.high], ['mid', '50–89%', bands.mid], ['low', 'under 50%', bands.low], ['none', 'nobody yet', bands.none]] as const).map(([k, l, v]) => (
                    <div key={k}><b>{pct(v)}</b><span><i className={`st-cell is-${k}`} />{l}</span></div>
                ))}
            </div>
            <div key={s.level} className="st-mosaic" onPointerOver={pick} onPointerDown={pick} onPointerLeave={() => setOn(null)}>
                {s.courses.map((x, i) => (
                    <i key={x.c.abbr} data-i={i} className={`st-cell is-${bandOf(x)} ${on === x ? 'is-on' : ''}`} />
                ))}
            </div>
            <p className="st-readout" aria-live="polite">{on ? <><b>{on.c.abbr}</b> {on.c.title}<span>{num(on.enr)} of {num(on.places)} · {pct(on.fill)}</span></> : 'Point at a square to see the course.'}</p>
        </>
    );
};

// ── Schools ──
export const Schools: React.FC<{ s: StatsData }> = ({ s }) => (
    <div className="st-schools">
        <div className="is-head"><span /><span><i className="st-key" />Places taken</span><span><i className="st-key is-full" />Courses full</span></div>
        {s.schools.map((x) => (
            <div key={x.school} title={`${num(x.enr)} of ${num(x.places)} places in ${x.courses} courses`}>
                <b>{x.school}</b>
                <div className="st-pair"><div className="st-track"><span style={{ width: pct(Math.min(1, x.fill), 1) }} /></div><strong>{pct(x.fill)}</strong></div>
                <div className="st-pair is-full"><div className="st-track"><span style={{ width: pct(x.full, 1) }} /></div><strong>{pct(x.full)}</strong></div>
            </div>
        ))}
    </div>
);

// ── Places taken and given up, by day and hour ──
export const Activity: React.FC<{ s: StatsData }> = ({ s }) => {
    const top = Math.max(1, ...s.activity.flatMap((a) => a.hours));
    return (
        <div className="st-activity">
            <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="st-axis">{h % 3 ? '' : h}</span>)}
            {s.activity.map((a) => (
                <React.Fragment key={a.day}>
                    <span className="st-axis is-hour">{day(Date.parse(`${a.day}T12:00:00+05:00`))}</span>
                    {a.hours.map((v, h) => {
                        if (Date.parse(`${a.day}T${String(h).padStart(2, '0')}:00:00+05:00`) > s.now) return <i key={h} className="is-ahead" />;
                        // Log steps: an opening moves a thousand times more than a night hour.
                        const f = v ? Math.round(12 + 88 * (Math.log(v + 1) / Math.log(top + 1))) : 0;
                        return <i key={h} className={f >= 63 ? 'is-strong' : ''} style={{ '--f': `${f}%` } as React.CSSProperties} title={`${h}:00–${h + 1}:00: ${num(v)} places taken or given up`}>{v ? compact(v) : ''}</i>;
                    })}
                </React.Fragment>
            ))}
        </div>
    );
};
