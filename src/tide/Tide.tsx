// Tide: how seats filled during registration, per course and per section.
// A hidden page (/tide) for now, showing what the recorder stored (real.ts);
// /tide?sample shows the simulated registration used to design it.

import React from 'react';

import { Cross } from '../components/Icons';
import { Logo } from '../components/Logo';
import { ThemeButton } from '../components/ThemeButton';
import { LoadError } from '../components/LoadError';
import { Modal } from '../components/Modal';
import { PageNav } from '../components/PageNav';
import { TermSelect } from '../components/TermSelect';
import { useReqs } from '../lib/data';
import type { Course, ReqFile, Section, Term } from '../lib/data';
import { RECORDED } from '../lib/seatHistory';
import { hashOf, parseHash, useTermChoice } from '../lib/termChoice';
import { sectionWhen } from '../lib/plan';
import { dayKey, placesMoving } from '../lib/keydates';
import { useTheme } from '../lib/theme';
import { lineStyle, SectionChart, Spark, Swatch } from './Chart';
import type { Drawn } from './Chart';
import type { Anchors } from './lines';
import type { RealSource } from './real';
import { timelineOf } from './sample';
import type { Timeline } from './sample';
import { clock, day, daysScale, quietCuts, signed } from './scale';
import type { TimeScale } from './scale';
import { useSeats } from './seats';
import { capChanges, closedWith, courseAt, fillWith, freeAt, stateAt, totalOf, typeName } from './series';
import type { CourseSeries, SectionSeries } from './series';
import { lastView, motionOK, rememberView, useTideSettings } from './settings';
import type { SheetView } from './settings';
import { ReqBody } from '../components/ReqPanel';
import type { LineMode, Metric, TideSettings } from './settings';
import { SettingsMenu } from './SettingsMenu';

const PAGE = 60;
const pct = (v: number) => `${Math.round(v * 100)}%`;

type Source = RealSource;
const SAMPLE = new URLSearchParams(location.search).has('sample');
type Sort = 'az' | 'full';

interface Row {
    c: Course;
    s: CourseSeries;
    /** Enrolled now as a share of the first capacity (the card's number). */
    load: number;
    /** Enrolled now as a share of the capacity now (Fullest sorts by it). */
    fill: number;
    capRatio: number;
    removed: number;
    /** Sections the registrar closed (capacity set to 0). */
    closed: number;
    /** No seats left in the course because of that. */
    allClosed: boolean;
    added: number;
    /** A free seat somewhere in the course now. */
    open: boolean;
    /** Every part (lecture, lab...) has a section with a free seat now. */
    joinable: boolean;
    /** The whole registration, quiet weeks of this course cut out. */
    scale: TimeScale;
}

/** MAIN: from the morning of P1 to the day after the last round. */
const mainDays = (tl: Timeline) => {
    const a = tl.days.indexOf(tl.rounds[0].day), b = tl.days.indexOf(tl.rounds[tl.rounds.length - 1].day);
    return tl.days.slice(a, Math.min(b + 2, tl.days.length));
};

/**
 * The ALL axis for some sections: the rounds and the day after (as MAIN), then
 * each day as it comes, up to the add deadline. A week without a change is cut
 * out only once it is over, so the axis never shows days that have not come.
 */
const allScale = (tl: Timeline, sections: SectionSeries[], now: number) => {
    const main = mainDays(tl);
    const upTo = Math.max(tl.days.indexOf(main[main.length - 1]), tl.days.indexOf(dayKey(now)));
    const days = upTo < 0 ? tl.days : tl.days.slice(0, upTo + 1);
    const end = Math.min(tl.end, daysScale(days).to);
    return daysScale(days, 8, 22, .07,
        quietCuts([...tl.opens.map((o) => o.t), ...sections.flatMap((x) => x.changes.map((c) => c.t))], tl.start, end));
};

/** Line colour on the cards: how full the course is now, of its current capacity. */
const fullness = (fill: number) => (fill >= .9 ? 'bad' : fill >= .6 ? 'warn' : 'ok');

const rowOf = (src: Source, c: Course): Row => {
    const s = src.get(c);
    const at = Math.min(src.now, src.tl.end);
    const end = courseAt(s, at);
    let free = 0, closed = 0;
    const typeFree = new Map<string, boolean>();
    for (const x of s.sections) {
        const v = stateAt(x, at);
        if (!v) continue;
        if (closedWith(x, v)) closed++;
        free += Math.max(0, v.cap - v.enr);
        typeFree.set(x.type, (typeFree.get(x.type) ?? false) || v.cap > v.enr);
    }
    const allClosed = end.cap === 0 && closed > 0;
    return {
        c, s, closed, allClosed, load: end.load, fill: end.cap ? end.enr / end.cap : allClosed ? 1 : 0, capRatio: end.capRatio,
        removed: s.sections.filter((x) => x.removedAt).length,
        added: s.sections.filter((x) => x.addedAt).length,
        open: free > 0,
        joinable: typeFree.size > 0 && [...typeFree.values()].every(Boolean),
        scale: allScale(src.tl, s.sections, src.now),
    };
};

/** "ANT 214/SOC 214" -> "ANT" */
const subjectOf = (abbr: string) => abbr.split(/[\s/]/)[0];

/** The courses of this term in the Builder plan (same browser, kept in localStorage). */
const readPlan = (termId: string): string[] => {
    try {
        const s = JSON.parse(localStorage.getItem('kestly.plan') ?? '');
        return ((s?.terms?.[termId] ?? []) as { abbr: string }[]).map((c) => c.abbr);
    } catch {
        return [];
    }
};
const usePlanCourses = (termId: string) => {
    const [list, setList] = React.useState(() => readPlan(termId));
    React.useEffect(() => {
        const again = () => setList(readPlan(termId));
        again();
        const onStorage = (e: StorageEvent) => { if (e.key === 'kestly.plan') again(); };
        window.addEventListener('storage', onStorage);
        // Back from Builder in this tab (the page can be restored from memory).
        window.addEventListener('pageshow', again);
        return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', again); };
    }, [termId]);
    return list;
};


/** A number that counts to its new value instead of jumping (after an update). */
const useCountUp = (target: number) => {
    const [shown, setShown] = React.useState(target);
    const from = React.useRef(target);
    React.useEffect(() => {
        const start = from.current;
        if (start === target || !motionOK()) { from.current = target; setShown(target); return; }
        const t0 = performance.now(), ms = 800;
        let raf = 0;
        const step = (t: number) => {
            const u = Math.min(1, (t - t0) / ms), e = 1 - (1 - u) ** 3;
            const v = start + (target - start) * e;
            from.current = v;
            setShown(v);
            if (u < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [target]);
    return shown;
};

interface CardProps { r: Row, i: number, now: number, line: LineMode, metric: Metric, anchors: Anchors, onOpen: (abbr: string) => void }
const Card: React.FC<CardProps> = React.memo(({ r, i, now, line, metric, anchors, onOpen }) => {
    // % full, or % available (free seats, of the first capacity).
    const value = useCountUp(metric === 'pct' ? r.load : Math.max(0, r.capRatio - r.load));
    return (
        <button type="button" data-k={r.c.abbr} className={`card is-${fullness(r.fill)}`} style={{ '--i': Math.min(i, 16) } as React.CSSProperties} onClick={() => onOpen(r.c.abbr)}>
            <div className="card-head">
                <b>{r.c.abbr}</b>
                <span className="card-pct">{pct(value)}{metric === 'avail' && <small key="free"> free</small>}</span>
            </div>
            <div className="card-title">{r.c.title}</div>
            <Spark course={r.s} scale={r.scale} now={now} line={line} metric={metric} anchors={anchors} />
            <div className="card-foot">
                <span>{r.s.sections.length} section{r.s.sections.length === 1 ? '' : 's'}</span>
                {r.fill >= 1 && <span className="tag">{r.allClosed ? 'Closed' : 'Full'}</span>}
                {!r.allClosed && Math.abs(r.capRatio - 1) > .005 && <span className="tag">Seats {signed((r.capRatio - 1) * 100)}%</span>}
                {!r.allClosed && r.closed > 0 && <span className="tag">{r.closed} closed</span>}
                {r.added > 0 && <span className="tag">{r.added} new</span>}
                {r.removed > 0 && <span className="tag">{r.removed} removed</span>}
            </div>
        </button>
    );
});

/**
 * When new data changes which cards are shown or their order, cards glide from
 * where they were and new ones fade in (FLIP). Only near the screen, so a long
 * list costs nothing; typing, filters and paging are left alone (src unchanged),
 * and another semester's list rises in on its own.
 */
const useFlip = (box: React.RefObject<HTMLElement | null>, termId: string, src: unknown, keys: string) => {
    const last = React.useRef<{ termId: string, src: unknown, keys: string, pos: Map<string, [number, number]> } | null>(null);
    React.useEffect(() => {
        const forget = () => { last.current = null; };
        window.addEventListener('resize', forget);
        return () => window.removeEventListener('resize', forget);
    }, []);
    React.useLayoutEffect(() => {
        const el = box.current;
        const prev = last.current;
        if (!el) return;
        if (prev && prev.termId === termId && prev.keys === keys) { prev.src = src; return; }
        const o = el.getBoundingClientRect();
        const pos = new Map<string, [number, number]>();
        const items = [...el.querySelectorAll<HTMLElement>('[data-k]')];
        for (const it of items) {
            const r = it.getBoundingClientRect();
            pos.set(it.dataset.k!, [r.left - o.left, r.top - o.top]);
        }
        last.current = { termId, src, keys, pos };
        if (!prev || prev.termId !== termId || prev.src === src || !prev.keys || !motionOK()) return;
        const top = -o.top - innerHeight * 0.5, bottom = -o.top + innerHeight * 1.5;
        let fresh = 0;
        for (const it of items) {
            const [x, y] = pos.get(it.dataset.k!)!;
            if (y < top || y > bottom) continue;
            const was = prev.pos.get(it.dataset.k!);
            if (!was) {
                it.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)' }, { opacity: 1, transform: 'none' }],
                    { duration: 380, delay: 120 + Math.min(fresh++, 12) * 25, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
            } else if (Math.abs(was[0] - x) > 0.5 || Math.abs(was[1] - y) > 0.5) {
                it.animate([{ transform: `translate(${was[0] - x}px, ${was[1] - y}px)` }, { transform: 'none' }],
                    { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
            }
        }
    });
};

/** The courses at the top of the list when the page opens: their history loads first. */
const firstCourses = (term: Term, mine: boolean) => {
    const plan = new Set(mine ? readPlan(term.id) : []);
    return term.courses
        .filter((c) => c.sections.some((x) => x.cap > 0 || x.enr > 0) && (!mine || plan.has(c.abbr)))
        .map((c) => c.abbr)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, PAGE);
};

/** Auto-update: every 15 s right after an opening, every minute while registration
 *  is open (half an hour before the first opening to the add deadline), else every 5 minutes. */
const autoPeriod = (tl: Timeline, t: number) => {
    if (t < tl.opens[0].t - 30 * 60_000 || t > tl.end) return 5 * 60_000;
    return tl.opens.some((o) => t >= o.t - 60_000 && t < o.t + 5 * 60_000) ? 15_000 : 60_000;
};

export const Tide: React.FC = () => {
    const { theme, toggle } = useTheme();
    const { settings, set, reset, reduceMotion, setReduceMotion } = useTideSettings();
    const { termId: chosen, picked, pick } = useTermChoice(SAMPLE ? RECORDED.slice(0, 1) : RECORDED);
    const termId = chosen!;
    const reqs = useReqs(termId);
    const seats = useSeats(termId, SAMPLE, (t) => firstCourses(t, settings.mine));
    const { term, src, busy, error, update } = seats;
    const plan = usePlanCourses(seats.termId);
    const [query, setQuery] = React.useState('');
    const [sort, setSort] = React.useState<Sort>('az');
    const [shown, setShown] = React.useState(PAGE);
    const [open, setOpen] = React.useState<string | null>(() => parseHash(location.hash).course);
    const more = React.useRef<HTMLDivElement>(null);

    // Auto-update while registration is open, only while the page is seen.
    const autoOn = settings.auto && !SAMPLE;
    const { lastUpdate } = seats;
    React.useEffect(() => {
        const tl = timelineOf(termId);
        if (!autoOn || !tl) return;
        let timer = 0;
        const tick = () => {
            const p = autoPeriod(tl, Date.now());
            if (placesMoving(termId, Date.now()) && document.visibilityState === 'visible' && Date.now() - lastUpdate() > p - 3000) void update();
            timer = window.setTimeout(tick, p);
        };
        timer = window.setTimeout(tick, autoPeriod(tl, Date.now()));
        // Back on the page after a while: catch up at once.
        const onVisible = () => {
            const p = autoPeriod(tl, Date.now());
            if (placesMoving(termId, Date.now()) && document.visibilityState === 'visible' && Date.now() - lastUpdate() > p) void update();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
    }, [autoOn, termId, update, lastUpdate]);

    // The list on opening, and each new one (filters, order, semester), rises in, card after card; the rest apply at once.
    const [listKey, setListKey] = React.useState(0);
    const change = React.useCallback((patch: Partial<TideSettings>) => {
        set(patch);
        if ('filter' in patch || 'mine' in patch) { setShown(PAGE); setListKey((k) => k + 1); }
    }, [set]);

    const pickTerm = (id: string) => { if (id !== termId) { setOpen(null); pick(id); } };
    React.useEffect(() => { setShown(PAGE); window.scrollTo({ top: 0 }); }, [seats.termId]);
    React.useEffect(() => {
        history.replaceState(null, '', open || picked ? hashOf(termId, open) : location.pathname + location.search);
    }, [open, picked, termId]);
    React.useEffect(() => {
        const on = () => setOpen(parseHash(location.hash).course);
        window.addEventListener('hashchange', on);
        return () => window.removeEventListener('hashchange', on);
    }, []);

    const rows = React.useMemo(() => (src ? src.courses.map((c) => rowOf(src, c)) : []), [src]);
    const anchors = React.useMemo<Anchors>(() => ({ snaps: src?.snaps ?? [], opens: src ? src.tl.opens.map((o) => o.t) : [] }), [src]);
    const openCourse = React.useCallback((abbr: string) => setOpen(abbr), []);

    const q = query.trim().toLowerCase();
    const mine = React.useMemo(() => new Set(plan), [plan]);
    const list = React.useMemo(() => {
        const hit = rows.filter((r) => (!q || r.c.abbr.toLowerCase().includes(q) || r.c.title.toLowerCase().includes(q))
            && (!settings.mine || mine.has(r.c.abbr))
            && (settings.filter === 'all' || (settings.filter === 'open' ? r.open : r.joinable)));
        return sort === 'full'
            ? hit.sort((a, b) => b.fill - a.fill || b.load - a.load)
            : hit.sort((a, b) => a.c.abbr.localeCompare(b.c.abbr));
    }, [rows, q, sort, settings.mine, settings.filter, mine]);

    // More cards as the end of the list scrolls into view.
    React.useEffect(() => {
        const el = more.current;
        if (!el) return;
        const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setShown((n) => n + PAGE); }, { rootMargin: '600px' });
        io.observe(el);
        return () => io.disconnect();
    }, [shown, list.length]);

    // A-Z: under a heading per subject.
    const visible = list.slice(0, shown);
    const groups: { key: string, rows: Row[] }[] = [];
    for (const r of visible) {
        const key = sort === 'az' ? subjectOf(r.c.abbr) : '';
        if (groups[groups.length - 1]?.key !== key) groups.push({ key, rows: [] });
        groups[groups.length - 1].rows.push(r);
    }

    const current = open ? rows.find((r) => r.c.abbr === open) : undefined;
    const listBox = React.useRef<HTMLDivElement>(null);
    useFlip(listBox, seats.termId, src, groups.map((g) => `${g.key}:${g.rows.map((r) => r.c.abbr).join(',')}`).join(';'));

    return (
        <div className="app tide">
            <header className="top">
                <a className="brand" href="/" aria-label="Kestly home">
                    <Logo />
                    <span className="brand-name">Kestly</span>
                </a>
                <PageNav current="tide" />
                <div className="spacer" />
                {SAMPLE
                    ? <span className="sample-pill" title="Real courses and capacities; simulated enrolment">Sample data</span>
                    : (
                        // Auto-update on: the button folds away (it updates by itself).
                        <div className={`update-wrap ${autoOn ? 'is-hidden' : ''}`} aria-hidden={autoOn}>
                            <div className="update-fold">
                                <button type="button" className={`btn update-btn ${busy ? 'is-busy' : ''}`} onClick={update} disabled={busy || !term} tabIndex={autoOn ? -1 : undefined}
                                    title={src ? `Registrar data from ${day(src.now)}, ${clock(src.now)}` : undefined}>
                                    <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4.5h-4.5" /></svg>
                                    <span className="hide-xs">Update</span>
                                    {src && <span key={src.now} className="update-at">{clock(src.now)}</span>}
                                </button>
                            </div>
                        </div>
                    )}
                {!SAMPLE && <TermSelect terms={RECORDED} value={termId} onChange={pickTerm} />}
                <SettingsMenu settings={settings} set={change} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion} reset={reset} />
                <ThemeButton theme={theme} onToggle={toggle} />
            </header>

            <main className="tide-main">
                <div className="tide-tools">
                    <div className="search">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                        <input type="search" autoComplete="off" placeholder="Search a course" value={query}
                            onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} aria-label="Search courses" />
                    </div>
                    <div className="chips" role="radiogroup" aria-label="Order">
                        {([['az', 'A–Z'], ['full', 'Fullest']] as [Sort, string][]).map(([v, l]) => (
                            <button key={v} type="button" role="radio" aria-checked={sort === v} className={`chip ${sort === v ? 'is-on' : ''}`}
                                onClick={() => { if (v === sort) return; setSort(v); setShown(PAGE); setListKey((k) => k + 1); }}>{l}</button>
                        ))}
                    </div>
                    {(settings.mine || settings.filter !== 'all') && (
                        <div className="active-filters">
                            {settings.mine && (
                                <button type="button" className="filter-pill" onClick={() => change({ mine: false })} title="Show every course">
                                    My courses<Cross size={9} />
                                </button>
                            )}
                            {settings.filter !== 'all' && (
                                <button key={settings.filter} type="button" className="filter-pill" onClick={() => change({ filter: 'all' })} title="Show every course">
                                    {settings.filter === 'open' ? 'Not full' : 'Can join'}<Cross size={9} />
                                </button>
                            )}
                        </div>
                    )}
                </div>

                <LoadError busy={busy} onRetry={seats.retry} text={seats.leaving || !error ? null : !src ? 'Couldn’t load the numbers.'
                    : src.part ? 'Couldn’t load all the courses.' : `Couldn’t load the newest numbers. These are from ${day(src.now)}, ${clock(src.now)}.`} />
                {/* While loading: the shapes of the page, not a message. */}
                {!src && !error && seats.firstVisit && (
                    <section className="group is-loading" aria-busy="true" aria-label="Loading courses">
                        <div className="group-head skel skel-head" />
                        <div className="cards">
                            {Array.from({ length: 12 }, (_, i) => (
                                <div key={i} className="card skel-card" aria-hidden>
                                    <div className="skel skel-line is-code" />
                                    <div className="skel skel-line is-title" />
                                    <div className="skel skel-spark" />
                                    <div className="skel skel-line is-foot" />
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                <div key={`${seats.termId}:${listKey}`} ref={listBox} className={`tide-list list-swap ${seats.leaving ? 'is-leaving' : ''}`}>
                    {groups.map((g) => (
                        <section key={g.key || 'all'} className="group">
                            {g.key && <h2 className="group-head" data-k={`group:${g.key}`}>{g.key}</h2>}
                            <div className="cards">
                                {g.rows.map((r) => <Card key={r.c.abbr} r={r} i={visible.indexOf(r)} now={src!.now} line={settings.line} metric={settings.metric} anchors={anchors} onOpen={openCourse} />)}
                            </div>
                        </section>
                    ))}
                </div>
                {list.length > shown && <div ref={more} className="more-sentinel" />}
                {src && !list.length && (
                    <div className="empty">
                        {q ? <p>No course matches “{query}”{settings.mine || settings.filter !== 'all' ? ' with these filters' : ''}.</p>
                            : settings.mine && !plan.length ? <p>Your Builder plan has no courses for this term yet. <a href="/craft">Open Builder</a></p>
                                : <p>No course fits these filters.</p>}
                        {(settings.mine || settings.filter !== 'all') && (
                            <button type="button" className="btn" onClick={() => change({ mine: false, filter: 'all' })}>Show every course</button>
                        )}
                    </div>
                )}
            </main>

            {current && src && !seats.leaving && <CourseSheet row={current} course={term?.courses.find((c) => c.abbr === current.s.abbr)} reqs={reqs} tl={src.tl} now={src.now} anchors={anchors} settings={settings} onClose={() => setOpen(null)} />}
        </div>
    );
};

// ── One course: its sections of one type on one chart ──
type Range = 'all' | 'main' | number;
/** The "All" line: the text colour, thicker, so it never reads as one more section. */
const TOTAL_STYLE = { color: 'var(--text)', dash: '', thick: true };


interface SheetProps { row: Row, course?: Course, reqs: { file?: ReqFile, missing: boolean }, tl: Timeline, now: number, anchors: Anchors, settings: TideSettings, onClose: () => void }
const CourseSheet: React.FC<SheetProps> = ({ row, course, reqs, tl, now, anchors, settings, onClose }) => {
    const closeRef = React.useRef<HTMLButtonElement>(null);
    const s = row.s;
    const types = [...new Set(s.sections.map((x) => x.type))];
    const [type, setType] = React.useState<string>(types.includes('L') ? 'L' : types[0]);
    const [range, setRange] = React.useState<Range>('all');
    const [view, setViewState] = React.useState<SheetView>(() => (settings.view === 'last' ? lastView() : settings.view));
    const setView = (v: SheetView) => { setViewState(v); rememberView(v); };
    const [focus, setFocus] = React.useState<string | null>(null);
    const [hoverKey, setHoverKey] = React.useState<string | null>(null);

    // A section keeps its line style whatever is shown: styles follow its place in its type.
    const ofType = React.useMemo(() => s.sections.filter((x) => x.type === type), [s, type]);
    // "All": the type's sections as one line, when there is more than one.
    const total = React.useMemo(() => (ofType.length > 1 ? totalOf(`${s.abbr}|All ${type}`, type, ofType) : null), [s.abbr, type, ofType]);
    // ALL: the whole registration, weeks without a change cut out; P1-P3: that round's day.
    const base: TimeScale = React.useMemo(
        () => (range === 'all' ? allScale(tl, ofType, now)
            : range === 'main' ? daysScale(mainDays(tl))
                : daysScale([tl.rounds.find((r) => r.n === range)!.day])),
        [range, tl, ofType, now],
    );
    const drawn: Drawn[] = [
        ...(total ? [{ s: total, style: TOTAL_STYLE }] : []),
        ...ofType.map((sec, i) => ({ s: sec, style: lineStyle(i) })),
    ];

    return (
        <Modal className="tide-sheet" labelledBy="tide-sheet-title" focus={closeRef} sheet onClose={onClose}>{(close) => (<>
            <div className="sheet-head">
                <div>
                    <h2 id="tide-sheet-title">{s.abbr}</h2>
                    <div className="muted">{s.title}</div>
                </div>
                <button ref={closeRef} type="button" className="btn modal-close" onClick={close} aria-label="Close"><Cross size={12} /></button>
            </div>

            <div className="sheet-tools">
                {view === 'chart' && <div className="chips" role="radiogroup" aria-label="Range">
                    {(['all', 'main', ...tl.rounds.map((r) => r.n)] as Range[]).map((r) => (
                        <button key={r} type="button" role="radio" aria-checked={range === r} className={`chip ${range === r ? 'is-on' : ''}`}
                            title={typeof r === 'number' ? day(daysScale([tl.rounds.find((x) => x.n === r)!.day]).from) : undefined}
                            onClick={() => setRange(r)}>{typeof r === 'number' ? `P${r}` : r.toUpperCase()}</button>
                    ))}
                </div>}
                {types.length > 1 && view !== 'reqs' && (
                    <div className="chips" role="radiogroup" aria-label="Section type">
                        {types.map((t) => (
                            <button key={t} type="button" role="radio" aria-checked={type === t} className={`chip ${type === t ? 'is-on' : ''}`}
                                onClick={() => { setType(t); setFocus(null); }}>{typeName(t)}s</button>
                        ))}
                    </div>
                )}
                <div className="chips view-switch" role="radiogroup" aria-label="View">
                    {([['chart', 'Chart'], ['table', 'Table'], ['reqs', 'P']] as const).map(([v, l]) => (
                        <button key={v} type="button" role="radio" aria-checked={view === v} className={`chip ${view === v ? 'is-on' : ''} ${v === 'reqs' ? 'chip-p' : ''}`}
                            title={v === 'reqs' ? 'Prerequisites and registration priority' : undefined}
                            aria-label={v === 'reqs' ? 'Prerequisites and registration priority' : undefined}
                            onClick={() => setView(v)}>{l}</button>
                    ))}
                </div>
            </div>

            <div key={view} className="view-swap">
            {view === 'reqs' ? <div className="req-body sheet-reqs"><ReqBody abbr={s.abbr} termName="Spring 2027" reqs={reqs} /></div>
            : view === 'table' ? <NowTable rows={drawn.map((d) => d.s)} total={total} tl={tl} course={course} /> : (<>
            <SectionChart lines={drawn} base={base} viewKey={`${range}|${type}`} opens={tl.opens} now={now} focus={hoverKey ?? focus}
                line={settings.line} points={settings.points} tips={settings.tips} metric={settings.metric} anchors={anchors} />

            <div className="legend">
                {drawn.map(({ s: sec, style }) => {
                    const now = stateAt(sec, tl.end);
                    const cc = capChanges(sec);
                    return (
                        <button key={sec.key} type="button" className={`legend-item ${sec === total ? 'is-total' : ''} ${now ? `fill-${fullness(fillWith(sec, now))}` : ''} ${focus === sec.key ? 'is-on' : ''}`} aria-pressed={focus === sec.key}
                            onClick={() => setFocus((f) => (f === sec.key ? null : sec.key))}
                            onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHoverKey(sec.key); }} onPointerLeave={() => setHoverKey(null)}>
                            <Swatch style={style} />
                            <b>{sec.st}</b>
                            {now ? <span className="muted">{now.enr}/{now.cap}</span> : <span className="muted">removed</span>}
                            {cc.length > 0 && <span className="tag">{cc[0].from}→{cc[cc.length - 1].to}</span>}
                            {now && closedWith(sec, now) && <span className="tag">closed</span>}
                            {sec.addedAt && <span className="tag">new</span>}
                        </button>
                    );
                })}
            </div>
            </>)}
            </div>
        </>)}</Modal>
    );
};

/**
 * Text wider than its cell rolls like a ticker: it waits at the start, slides
 * one copy away while the next copy follows, and so lands at the start again.
 * Fits, or less motion wanted: it stays still and the rest is in its title.
 */
const Roll: React.FC<{ text: string }> = ({ text }) => {
    const box = React.useRef<HTMLSpanElement>(null);
    const first = React.useRef<HTMLSpanElement>(null);
    const track = React.useRef<HTMLSpanElement>(null);
    const [shift, setShift] = React.useState(0);
    React.useLayoutEffect(() => {
        const el = box.current, one = first.current;
        if (!el || !one) return;
        const measure = () => {
            const over = one.offsetWidth > el.clientWidth + 1;
            // One copy plus the gap after it: sliding by this lands the second copy where the first began.
            setShift(over && motionOK() ? one.offsetWidth + ROLL_GAP : 0);
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [text]);
    React.useEffect(() => {
        const t = track.current;
        if (!t || !shift) return;
        const pause = 1800, move = (shift / 34) * 1000;
        const total = pause + move;
        const a = t.animate(
            [{ transform: 'translateX(0)' }, { transform: 'translateX(0)', offset: pause / total, easing: 'linear' }, { transform: `translateX(${-shift}px)` }],
            { duration: total, iterations: Infinity },
        );
        return () => a.cancel();
    }, [shift]);
    return (
        <span ref={box} className={`roll ${shift ? 'is-rolling' : ''}`} title={text}>
            <span ref={track} className="roll-track">
                <span ref={first}>{text}</span>
                {shift > 0 && <span aria-hidden style={{ paddingLeft: ROLL_GAP }}>{text}</span>}
            </span>
        </span>
    );
};
const ROLL_GAP = 36;

/** When and who: shown only where the table has room. */
const whenOf = (sec?: Section) => (sec ? sectionWhen(sec) : '');
const whoOf = (sec?: Section) => (sec ? sec.faculty || 'TBA' : '');

/** The numbers right now, one row per section of the type ("All" first). */
const NowTable: React.FC<{ rows: SectionSeries[], total: SectionSeries | null, tl: Timeline, course?: Course }> = ({ rows, total, tl, course }) => {
    const byName = new Map(course?.sections.map((x) => [x.st, x]));
    return (
    <div className="now-table-wrap">
        <table className="now-table">
            <thead>
                <tr><th>Section</th><th className="col-wide">Time</th><th className="col-wide">Instructor</th><th>Enrolled</th><th>Capacity</th><th>Free</th><th>Full</th></tr>
            </thead>
            <tbody>
                {rows.map((sec) => {
                    const v = stateAt(sec, tl.end);
                    const info = sec === total ? undefined : byName.get(sec.st);
                    const wide = (<>
                        <td className="col-wide col-text">{info && <Roll text={whenOf(info)} />}</td>
                        <td className="col-wide col-text">{info && <Roll text={whoOf(info)} />}</td>
                    </>);
                    if (!v) return <tr key={sec.key} className="is-removed"><th>{sec.st}</th>{wide}<td colSpan={4}>removed</td></tr>;
                    const fill = fillWith(sec, v);
                    return (
                        <tr key={sec.key} className={`fill-${fullness(fill)} ${sec === total ? 'is-total' : ''}`}>
                            <th>{sec.st}{sec.addedAt && <span className="tag">new</span>}</th>
                            {wide}
                            <td>{v.enr}</td>
                            <td>{v.cap}{v.cap !== sec.cap0 && <span className="muted"> (was {sec.cap0})</span>}</td>
                            <td>{freeAt(sec === total ? rows.filter((x) => x !== total) : [sec], tl.end)}</td>
                            <td><span className="meter"><span className="meter-bar" style={{ width: `${Math.min(100, fill * 100)}%` }} /></span><span className="meter-pct">{closedWith(sec, v) ? 'closed' : pct(fill)}</span></td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    </div>
    );
};
