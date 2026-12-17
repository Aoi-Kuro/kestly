import React from 'react';

import { fmtTime } from '../lib/plan';

export interface Block {
    key: string;
    abbr: string;
    st: string;
    color: number;
    day: string;
    start: number;
    end: number;
    room: string;
    faculty: string;
    conflict?: boolean;
    ghost?: boolean;
    active?: boolean;
    onClick?: () => void;
}

/** A picked section with no meeting time: drawn in rows under the grid. */
export interface OffGridBlock {
    key: string;
    abbr: string;
    st: string;
    color: number;
    online: boolean;
    faculty: string;
    active?: boolean;
    onClick?: () => void;
}

const DAYS: [string, string, string][] = [
    ['M', 'Monday', 'Mon'], ['T', 'Tuesday', 'Tue'], ['W', 'Wednesday', 'Wed'],
    ['R', 'Thursday', 'Thu'], ['F', 'Friday', 'Fri'], ['S', 'Saturday', 'Sat'],
];

/** Side-by-side lanes for blocks that overlap in time. */
export const layout = (blocks: Block[]) => {
    const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
    const out = new Map<string, { lane: number, lanes: number }>();
    let cluster: Block[] = [];
    let lanesEnd: number[] = [];
    let clusterEnd = -1;

    const flush = () => {
        cluster.forEach((b) => { out.get(b.key)!.lanes = lanesEnd.length; });
        cluster = []; lanesEnd = []; clusterEnd = -1;
    };

    for (const b of sorted) {
        if (b.start >= clusterEnd) flush();
        let lane = lanesEnd.findIndex((end) => end <= b.start);
        if (lane === -1) { lane = lanesEnd.length; lanesEnd.push(b.end); } else lanesEnd[lane] = b.end;
        out.set(b.key, { lane, lanes: 1 });
        cluster.push(b);
        clusterEnd = Math.max(clusterEnd, b.end);
    }
    flush();
    return out;
};

/** fit: shrink the hours so the whole day fits the visible height. */
export const Calendar: React.FC<{ blocks: Block[], offGrid?: OffGridBlock[], fit?: boolean, fitHour?: number }> = ({ blocks, offGrid = [], fit, fitHour }) => {
    const showSat = blocks.some((b) => b.day === 'S');
    const days = DAYS.filter(([d]) => d !== 'S' || showSat);

    const first = Math.min(8 * 60, ...blocks.map((b) => Math.floor(b.start / 60) * 60));
    const last = Math.max(18 * 60, ...blocks.map((b) => Math.ceil(b.end / 60) * 60));
    const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first + i * 60);

    // Sections without a time: one row per kind ("Online", "No time"), one per
    // day column, wrapping onto more rows; the label only on a kind's first row.
    const offRows: { label: string, items: OffGridBlock[] }[] = [];
    for (const [label, items] of [['Online', offGrid.filter((b) => b.online)], ['No time', offGrid.filter((b) => !b.online)]] as const) {
        for (let i = 0; i < items.length; i += days.length) offRows.push({ label: i ? '' : label, items: items.slice(i, i + days.length) });
    }

    const [now, setNow] = React.useState(() => new Date());
    React.useEffect(() => {
        const t = window.setInterval(() => setNow(new Date()), 60_000);
        return () => window.clearInterval(t);
    }, []);
    const todayLetter = 'SMTWRFS'[now.getDay()];
    const nowMin = now.getHours() * 60 + now.getMinutes();

    return (
        <div className={`cal ${fit ? 'is-fit' : ''}`} style={{ '--cols': days.length, '--rows': hours.length, ...(fit && fitHour ? { '--fit-hour': `${fitHour}px` } : {}) } as React.CSSProperties}>
            <div className="cal-head">
                <div className="cal-corner" />
                {days.map(([d, long, short]) => (
                    <div key={d} className={`cal-day-name ${d === todayLetter ? 'is-today' : ''}`}>
                        <span className="long">{long}</span><span className="short">{short}</span>
                    </div>
                ))}
            </div>
            <div className="cal-body">
                <div className="cal-hours">
                    {hours.map((h) => <div key={h} className="cal-hour">{fmtTime(h)}</div>)}
                </div>
                {days.map(([d]) => {
                    const dayBlocks = blocks.filter((b) => b.day === d);
                    const lanes = layout(dayBlocks);
                    return (
                        <div key={d} className="cal-col">
                            {hours.map((h) => <div key={h} className="cal-cell" />)}
                            {d === todayLetter && nowMin > first && nowMin < last && (
                                <div className="cal-now" style={{ top: `calc(${(nowMin - first) / 60} * var(--hour))` }} />
                            )}
                            {dayBlocks.map((b) => {
                                const { lane, lanes: n } = lanes.get(b.key)!;
                                return (
                                    <button
                                        type="button"
                                        key={b.key}
                                        className={`block c${b.color} ${b.conflict ? 'is-conflict' : ''} ${b.ghost ? 'is-ghost' : ''} ${b.active ? 'is-active' : ''}`}
                                        style={{
                                            top: `calc(${(b.start - first) / 60} * var(--hour))`,
                                            height: `calc(${(b.end - b.start) / 60} * var(--hour) - 2px)`,
                                            left: `calc(${lane / n} * 100% + 2px)`,
                                            width: `calc(${1 / n} * 100% - 4px)`,
                                        }}
                                        onClick={b.onClick}
                                        tabIndex={b.ghost ? -1 : 0}
                                        title={`${b.abbr} ${b.st} · ${fmtTime(b.start)}–${fmtTime(b.end)}${b.room ? ` · ${b.room}` : ''}${b.faculty ? ` · ${b.faculty}` : ''}`}
                                    >
                                        <span className="block-title">{b.abbr} <span className="block-st">{b.st}</span></span>
                                        <span className="block-meta">{fmtTime(b.start)}–{fmtTime(b.end)}</span>
                                        {b.room && <span className="block-meta">{b.room.replace(/\s*-\s*cap:\d+/g, '')}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    );
                })}
            </div>
            {offRows.length > 0 && (
                <div className="cal-off">
                    {offRows.map(({ label, items }, ri) => (
                        <div key={ri} className="cal-off-row">
                            <div className="cal-off-label">{label}</div>
                            {days.map(([d], i) => {
                                const b = items[i];
                                return (
                                    <div key={d} className="cal-off-cell">
                                        {b && (
                                            <button type="button" className={`block c${b.color} ${b.active ? 'is-active' : ''}`} onClick={b.onClick}
                                                title={`${b.abbr} ${b.st} · ${b.online ? 'Online' : 'No time set'}${b.faculty ? ` · ${b.faculty}` : ''}`}>
                                                <span className="block-title">{b.abbr} <span className="block-st">{b.st}</span></span>
                                                {b.faculty && <span className="block-meta">{b.faculty}</span>}
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
