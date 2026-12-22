// Monitor's settings: a gear in the top bar opening a small panel (a sheet from
// the bottom on phones). Every choice applies at once and is remembered.

import React from 'react';
import { createPortal } from 'react-dom';

import type { CourseFilter, LineMode, Metric, OpenView, TideSettings } from './settings';

interface Props {
    settings: TideSettings;
    set: (patch: Partial<TideSettings>) => void;
    reduceMotion: boolean;
    setReduceMotion: (on: boolean) => void;
}

/** One choice of a few, a thumb sliding under the chosen one. */
function Seg<T extends string>({ value, options, onChange, label }: { value: T, options: [T, React.ReactNode, string?][], onChange: (v: T) => void, label: string }) {
    const i = Math.max(0, options.findIndex(([v]) => v === value));
    return (
        <div className="tseg" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': i } as React.CSSProperties}>
            <span className="tseg-thumb" aria-hidden />
            {options.map(([v, l, title]) => (
                <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'is-on' : ''} title={title}
                    onClick={() => onChange(v)}>{l}</button>
            ))}
        </div>
    );
}

const Switch: React.FC<{ on: boolean, onChange: (on: boolean) => void, label: string }> = ({ on, onChange, label }) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}>
        <span className="switch-knob" />
    </button>
);

/** A tiny drawing of each line style; it draws itself again when chosen. */
const LineIcon: React.FC<{ mode: LineMode, on: boolean }> = ({ mode, on }) => {
    const d = mode === 'steps' ? 'M2 12H9V5H16V3H22' : mode === 'smooth' ? 'M2 12C7 12 8 5 13 4.5S19 3 22 3' : 'M2 12L9 5L16 4L22 3';
    return (
        <svg key={on ? 'on' : 'off'} className={`line-icon ${on ? 'is-on' : ''}`} viewBox="0 0 24 15" aria-hidden>
            <path d={d} pathLength={1} />
        </svg>
    );
};

/** The same for the ways a course opens: a chart, a table, or the clock of "last used". */
const ViewIcon: React.FC<{ view: OpenView, on: boolean }> = ({ view, on }) => {
    const d = view === 'chart' ? 'M3 13L9 7L13 10L21 3'
        : view === 'table' ? 'M3 3H21V13H3ZM3 8H21M10 3V13'
            : 'M4.5 4.5A7 7 0 1 1 3 8.5M3 3V5.5H5.5M12 4.5V8L14.5 10';
    return (
        <svg key={on ? 'on' : 'off'} className={`line-icon ${on ? 'is-on' : ''}`} viewBox="0 0 24 16" aria-hidden>
            <path d={d} pathLength={1} />
        </svg>
    );
};

const Row: React.FC<{ label: string, children: React.ReactNode, stack?: boolean }> = ({ label, children, stack }) => (
    <div className={`set-row ${stack ? 'is-stack' : ''}`}>
        <div className="set-label"><span>{label}</span></div>
        {children}
    </div>
);

export const SettingsMenu: React.FC<Props> = ({ settings: st, set, reduceMotion, setReduceMotion }) => {
    const [open, setOpen] = React.useState(false);
    const [closing, setClosing] = React.useState(false);
    const btn = React.useRef<HTMLButtonElement>(null);
    const panel = React.useRef<HTMLDivElement>(null);
    const [pos, setPos] = React.useState<{ top: number, right: number } | null>(null);

    const place = React.useCallback(() => {
        const r = btn.current?.getBoundingClientRect();
        if (r) setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    }, []);
    const close = React.useCallback(() => setClosing(true), []);
    const toggle = () => { if (open && !closing) close(); else { place(); setClosing(false); setOpen(true); } };

    // Closing: the panel's fade-out ends it (or a timer, where animations are skipped).
    React.useEffect(() => {
        if (!closing) return;
        const t = window.setTimeout(() => { setOpen(false); setClosing(false); }, 260);
        return () => window.clearTimeout(t);
    }, [closing]);

    React.useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (!panel.current?.contains(t) && !btn.current?.contains(t)) close();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
        window.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', place);
        return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', place); };
    }, [open, close, place]);

    return (
        <>
            <button ref={btn} type="button" className={`btn settings-btn ${open && !closing ? 'is-open' : ''}`} onClick={toggle}
                aria-label="Settings" aria-expanded={open && !closing} title="Settings">
                <svg className="icon" viewBox="0 0 24 24" aria-hidden>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
            </button>
            {open && pos && createPortal(
                <div className={`set-layer ${closing ? 'is-closing' : ''}`}>
                    <div className="set-scrim" aria-hidden onPointerDown={close} />
                    <div ref={panel} className="set-panel" role="dialog" aria-label="Monitor settings" style={{ top: pos.top, right: pos.right }}>
                        <div className="set-grip" aria-hidden />
                        <section className="set-sec" style={{ '--i': 0 } as React.CSSProperties}>
                            <h3>Courses</h3>
                            <Row label="Filter" stack>
                                <Seg<CourseFilter> label="Filter" value={st.filter} onChange={(filter) => set({ filter })} options={[
                                    ['all', 'All', 'Every course'],
                                    ['open', 'Not full', 'Courses with at least one free seat'],
                                    ['joinable', 'Can join', 'Each part (lecture, lab…) still has a section with a free seat'],
                                ]} />
                            </Row>
                            <Row label="My courses only">
                                <Switch label="My courses only" on={st.mine} onChange={(mine) => set({ mine })} />
                            </Row>
                        </section>
                        <section className="set-sec" style={{ '--i': 1 } as React.CSSProperties}>
                            <h3>Charts</h3>
                            <Row label="Line" stack>
                                <Seg<LineMode> label="Line" value={st.line} onChange={(line) => set({ line })} options={[
                                    ['steps', <><LineIcon mode="steps" on={st.line === 'steps'} />Steps</>, 'Each download’s numbers, held until the next one'],
                                    ['smooth', <><LineIcon mode="smooth" on={st.line === 'smooth'} />Smooth</>, 'Each change spread over the time since the download before it'],
                                    ['straight', <><LineIcon mode="straight" on={st.line === 'straight'} />Straight</>, 'Each change spread over the time since the download before it'],
                                ]} />
                            </Row>
                            <Row label="Data points">
                                <Switch label="Data points" on={st.points} onChange={(points) => set({ points })} />
                            </Row>
                            <Row label="Show" stack>
                                <Seg<Metric> label="Show" value={st.metric} onChange={(metric) => set({ metric })} options={[
                                    ['pct', '% full', 'Seats taken, as a share of the first capacity'],
                                    ['avail', '% available', 'Seats free, as a share of the first capacity'],
                                ]} />
                            </Row>
                            <Row label="Open courses as" stack>
                                <Seg<OpenView> label="Open courses as" value={st.view} onChange={(view) => set({ view })} options={[
                                    ['chart', <><ViewIcon view="chart" on={st.view === 'chart'} />Chart</>],
                                    ['table', <><ViewIcon view="table" on={st.view === 'table'} />Table</>],
                                    ['last', <><ViewIcon view="last" on={st.view === 'last'} />Last used</>, 'As you last looked at a course'],
                                ]} />
                            </Row>
                        </section>
                        <section className="set-sec" style={{ '--i': 2 } as React.CSSProperties}>
                            <h3>General</h3>
                            <Row label="Auto-update">
                                <Switch label="Auto-update" on={st.auto} onChange={(auto) => set({ auto })} />
                            </Row>
                            <Row label="Reduce motion">
                                <Switch label="Reduce motion" on={reduceMotion} onChange={setReduceMotion} />
                            </Row>
                        </section>
                        <a className="set-link" href="https://github.com/Aoi-Kuro/kestly" target="_blank" rel="noopener noreferrer"
                            style={{ '--i': 3 } as React.CSSProperties}>
                            <svg className="set-gh" viewBox="0 0 16 16" aria-hidden>
                                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                            </svg>
                            <span>Kestly on GitHub</span>
                            <svg className="set-arrow" viewBox="0 0 24 24" aria-hidden><path d="M7 17 17 7M9 7h8v8" /></svg>
                        </a>
                    </div>
                </div>,
                document.body,
            )}
        </>
    );
};
