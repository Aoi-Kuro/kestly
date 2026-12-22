import React from 'react';

import {
    clock, day, dayKey, GROUPS, groupsOf, hourOf, phaseAt, PHASE_NAME, stations, weekday,
    type Group, type KeyDates, type Phase,
} from '../lib/keydates';
import { Cross } from './Icons';
import { Modal } from './Modal';

const GROUP_KEY = 'kestly.group';
const readGroup = (): Group | null => {
    try { const g = localStorage.getItem(GROUP_KEY); return GROUPS.some((x) => x.id === g) ? g as Group : null; } catch { return null; }
};

/** Ticks once a second while mounted. */
const useNow = () => {
    const [now, setNow] = React.useState(() => Date.now());
    React.useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, []);
    return now;
};

// Lane chart window: each registration day is drawn from 8:00 to 18:00.
const DAY_FROM = 8, DAY_TO = 18;
const pct = (h: number) => `${(Math.min(Math.max(h, DAY_FROM), DAY_TO) - DAY_FROM) / (DAY_TO - DAY_FROM) * 100}%`;

export const RegMap: React.FC<{ dates: KeyDates, onClose: () => void }> = ({ dates, onClose }) => {
    const now = useNow();
    const groups = groupsOf(dates);
    const [saved, setGroupState] = React.useState<Group | null>(readGroup);
    // A group this term has no table for (GSE Year 1 outside Summer 2026) counts as none.
    const group = saved && groups.some((g) => g.id === saved) ? saved : null;
    const setGroup = (g: Group) => { setGroupState(g); try { localStorage.setItem(GROUP_KEY, g); } catch { /* private mode */ } };

    const closeRef = React.useRef<HTMLButtonElement>(null);

    // On narrow screens the line scrolls sideways: start with "now" in view.
    const metroRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        const box = metroRef.current, pin = box?.querySelector<HTMLElement>('.metro-now');
        if (box && pin && box.scrollWidth > box.clientWidth) box.scrollLeft = pin.offsetLeft + 46 - box.clientWidth / 2;
    }, []);

    const list = stations(dates, group);
    const next = list.find((s) => s.at > now);
    const phase = phaseAt(dates, group, now);

    // Metro line: stations evenly spaced; time is linear only between neighbours.
    const n = list.length;
    const xOf = (i: number) => (i / (n - 1)) * 100;
    let nowX = 0;
    if (now >= list[n - 1].at) nowX = 100;
    else if (now > list[0].at) {
        const i = list.findIndex((s, j) => s.at <= now && now < list[j + 1].at);
        // At most 80% of the way: a stop not yet reached never looks reached (the
        // night before Round 1 is 99% of the way from 'Schedules posted').
        nowX = xOf(i) + .8 * (now - list[i].at) / (list[i + 1].at - list[i].at) * (xOf(i + 1) - xOf(i));
    }
    const segPhase = (i: number): Phase => phaseAt(dates, group, list[i].at);
    // Phase captions: merge neighbouring segments in the same phase.
    const spans: { phase: Phase, from: number, to: number }[] = [];
    for (let i = 0; i < n - 1; i++) {
        const p = segPhase(i);
        const last = spans[spans.length - 1];
        if (last && last.phase === p) last.to = xOf(i + 1);
        else spans.push({ phase: p, from: xOf(i), to: xOf(i + 1) });
    }

    // Lane chart: one column per day that has a round opening on it.
    const days = [...new Set(dates.rounds.flatMap((r) => Object.values(r.opens).map(dayKey)))].sort();
    const columns = days.map((key) => {
        const cells = new Map<Group, { at: number, round: number }>();
        for (const r of dates.rounds) {
            for (const g of groups) {
                const at = r.opens[g.id];
                if (at !== undefined && dayKey(at) === key) cells.set(g.id, { at, round: r.n });
            }
        }
        const rounds = [...new Set([...cells.values()].map((c) => c.round))];
        const any = [...cells.values()][0].at;
        // a day only a group with its own table registers on (GSE's May 4)
        const ownOnly = [...cells.keys()].every((g) => dates.own?.[g]);
        return { key, cells, rounds, any, ownOnly };
    });

    return (
        <Modal className="regmap" label="Registration map" focus={closeRef} onClose={onClose}>{(close) => (<>
                <div className="regmap-head">
                    <div className="regmap-groups" role="radiogroup" aria-label="Your year">
                        {groups.map((g) => (
                            <button key={g.id} type="button" role="radio" aria-checked={group === g.id} title={g.title}
                                className={`regmap-group ${group === g.id ? 'is-on' : ''}`} onClick={() => setGroup(g.id)}>{g.label}</button>
                        ))}
                    </div>
                    <button ref={closeRef} type="button" className="btn modal-close" onClick={close} aria-label="Close"><Cross size={12} /></button>
                </div>

                <div className="metro-scroll" ref={metroRef}>
                    <div className="metro" style={{ '--now': `${nowX}%` } as React.CSSProperties}>
                        <div className="metro-rail">
                            {[false, true].map((done) => (
                                <div key={String(done)} className={done ? 'metro-done' : 'metro-todo'}>
                                    <div className="metro-inner">
                                        {list.slice(0, -1).map((s, i) => (
                                            <span key={i} className={`metro-seg ph-${segPhase(i)}`} style={{ left: `${xOf(i)}%`, width: `${xOf(i + 1) - xOf(i)}%` }} />
                                        ))}
                                    </div>
                                </div>
                            ))}
                            {now > list[0].at && now < list[n - 1].at && (
                                <div className="metro-now" style={{ left: `${nowX}%` }}><span>Now{'\u2003'}{day(now)}</span></div>
                            )}
                            {list.map((s, i) => {
                                const past = s.at <= now;
                                return (
                                    <div key={i} className={`metro-stop ph-${phaseAt(dates, group, s.at)} ${past ? 'is-past' : ''} ${s === next ? 'is-next' : ''} ${s.round ? 'is-round' : ''}`}
                                        style={{ left: `${xOf(i)}%` }}>
                                        <div className="metro-date">{day(s.at)}<small>{s.dateOnly ? weekday(s.at) : `${weekday(s.at)} ${clock(s.at)}`}</small></div>
                                        <span className="metro-dot" />
                                        <div className="metro-name">{s.name}</div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="metro-phases">
                            {spans.map((sp, i) => (
                                <span key={i} className={`metro-phase ph-${sp.phase} ${phase === sp.phase ? 'is-now' : ''}`} style={{ left: `${sp.from}%`, width: `${sp.to - sp.from}%` }}>{PHASE_NAME[sp.phase]}</span>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="lanes-title">Who registers when</div>
                <div className="lanes-scroll">
                    <div className="lanes" style={{ gridTemplateColumns: `112px repeat(${columns.length}, minmax(120px, 1fr))` }}>
                        <span />
                        {columns.map((c) => (
                            <div key={c.key} className={`lane-day ${dayKey(now) === c.key ? 'is-today' : ''}`}>
                                <b>{c.ownOnly ? 'Registration opens' : `Round ${c.rounds.join(' & ')}`}</b>
                                <span>{weekday(c.any)}, {day(c.any)}</span>
                            </div>
                        ))}
                        {groups.map((g) => (
                            <React.Fragment key={g.id}>
                                <button type="button" title={g.title} className={`lane-label ${group === g.id ? 'is-on' : ''}`} onClick={() => setGroup(g.id)}>{g.label}</button>
                                {columns.map((c) => {
                                    const cell = c.cells.get(g.id);
                                    const today = dayKey(now) === c.key;
                                    return (
                                        <div key={c.key} className="lane-cell">
                                            {cell && (
                                                <span className={`lane-bar ${group === g.id ? 'is-on' : ''} ${cell.at <= now ? 'is-past' : ''}`} style={{ left: pct(hourOf(cell.at)) }}>
                                                    {clock(cell.at)}
                                                </span>
                                            )}
                                            {today && hourOf(now) >= DAY_FROM && hourOf(now) <= DAY_TO && <span className="lane-now" style={{ left: pct(hourOf(now)) }} />}
                                        </div>
                                    );
                                })}
                            </React.Fragment>
                        ))}
                    </div>
                </div>

        </>)}</Modal>
    );
};
