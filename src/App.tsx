import React from 'react';

import { Calendar, layout } from './components/Calendar';
import type { Block, OffGridBlock } from './components/Calendar';
import { AddRing, Cross, PGlyph, PRing } from './components/Icons';
import { Seats } from './components/Seats';
import { Select } from './components/Select';
import { LoadError } from './components/LoadError';
import { TermSelect } from './components/TermSelect';
import { keptTerm, loadTerm, loadTerms, sameTerm, usePlaces, useReqs } from './lib/data';
import { useTermChoice } from './lib/termChoice';
import type { Course, LoadedTerm, TermInfo } from './lib/data';
import {
    nextColor, overlaps, showWhen, typeName, typesOf, usePlan, withPlaces,
} from './lib/plan';
import type { PlannedCourse } from './lib/plan';
import { isFull } from './lib/seats';
import { useTheme } from './lib/theme';
import { Logo } from './components/Logo';
import { ThemeButton } from './components/ThemeButton';
import { download, toIcs, toText } from './lib/export';
import { toPdf } from './lib/pdf';
import type { PdfOptions } from './lib/pdf';
import { useLook } from './lib/look';
import { PdfPanel } from './components/PdfPanel';
import { LiveDot } from './components/LiveDot';
import { Menu } from './components/Menu';
import { RegMap } from './components/RegMap';
import { keyDatesFor } from './lib/keydates';
import { useChanges } from './lib/changes';
import { ChangesNotice } from './components/ChangesNotice';
import { ReqPanel } from './components/ReqPanel';
import { PageNav } from './components/PageNav';
import { CraftSettingsMenu } from './components/CraftSettingsMenu';
import { useCraftSettings } from './lib/craftSettings';

const LEVELS = [
    { value: 'all', label: 'All levels' },
    { value: 'UG', label: 'Undergraduate' },
    { value: 'GrM', label: 'Graduate' },
    { value: 'PhD', label: 'PhD' },
    { value: 'CPS NUFYP', label: 'Foundation' },
] as const;
type Level = typeof LEVELS[number]['value'];

/** Em space: separates side-by-side pieces of text (instead of a middle dot). */
const QUAD = '\u2003';

const GITHUB_URL = 'https://github.com/Aoi-Kuro/kestly';

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

export const App: React.FC = () => {
    const { state, update } = usePlan();

    const [terms, setTerms] = React.useState<TermInfo[]>([]);
    const [term, setTerm] = React.useState<LoadedTerm>();
    const [termLive, setTermLive] = React.useState(false);
    const [error, setError] = React.useState<string>();
    const [retrying, setRetrying] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [level, setLevel] = React.useState<Level>('all');
    const [activeAbbr, setActiveAbbr] = React.useState<string>();
    const [preview, setPreview] = React.useState<{ abbr: string, type: string, st: string } | null>(null);
    const [refreshing, setRefreshing] = React.useState(false);
    const [mapOpen, setMapOpen] = React.useState(false);
    const closeMap = React.useCallback(() => setMapOpen(false), []);
    // The course whose requirements and priorities are open.
    const [reqAbbr, setReqAbbr] = React.useState<string | null>(null);
    const closeReq = React.useCallback(() => setReqAbbr(null), []);
    const { theme, toggle: toggleTheme } = useTheme();
    const look = useLook();
    const { settings, set: setSetting, reset: resetSettings, reduceMotion, setReduceMotion } = useCraftSettings();
    const compact = settings.fit;
    // Previews off: a preview already showing goes too.
    React.useEffect(() => { if (!settings.preview) setPreview(null); }, [settings.preview]);

    // The section bar can wrap to two lines; the calendar's day row pins below it.
    const bar = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        const el = bar.current;
        if (!el) return;
        const set = () => document.documentElement.style.setProperty('--bar', `${el.offsetHeight}px`);
        set();
        const ro = new ResizeObserver(set);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // The newest term, unless another one was picked (the address keeps it).
    const { termId, pick: pickTerm } = useTermChoice(terms);
    const wanted = React.useRef(termId);
    wanted.current = termId;
    // Older snapshots have no "active" flag: treat the newest term as live.
    const isPast = terms.length > 0 && termId !== terms[0].id && terms.find((t) => t.id === termId)?.active !== true;
    const places = usePlaces(termId, settings.auto && !isPast);
    const reqs = useReqs(termId, isPast);

    React.useEffect(() => {
        loadTerms().then(setTerms).catch((e) => setError(String(e?.message ?? e)));
    }, []);

    React.useEffect(() => {
        if (!termId) return;
        // Opened before during this visit: shown at once, then checked for changes.
        setTerm(keptTerm(termId));
        setTermLive(false);
        setError(undefined);
        let shown = true; // an answer that comes after another term was picked is dropped
        loadTerm(termId).then(({ data, live }) => {
            if (!shown) return;
            setTerm((old) => (old && sameTerm(old, data) ? old : data));
            setTermLive(live);
        }).catch((e) => { if (shown) setError(String(e?.message ?? e)); });
        return () => { shown = false; };
    }, [termId]);

    const retry = React.useCallback(async () => {
        setRetrying(true);
        try {
            if (!terms.length) setTerms(await loadTerms());
            if (termId) {
                const { data, live } = await loadTerm(termId, true);
                if (wanted.current !== termId) { setRetrying(false); return; }
                setTerm(data);
                setTermLive(live);
            }
            setError(undefined);
        } catch { /* the message stays */ }
        setRetrying(false);
    }, [terms.length, termId]);

    // Teachers, times and rooms change too: ask again every few minutes. An
    // unchanged file costs a 304; a changed one replaces the term in place.
    const reloadTerm = React.useCallback(async () => {
        if (!termId) return;
        try {
            const { data, live } = await loadTerm(termId, true);
            if (wanted.current !== termId) return;
            setTerm((old) => (old && sameTerm(old, data) ? old : data));
            setTermLive(live);
        } catch { /* keep what we have */ }
    }, [termId]);
    React.useEffect(() => {
        if (isPast) return; // final
        const tick = () => { if (document.visibilityState === 'visible') reloadTerm(); };
        const id = window.setInterval(tick, 5 * 60_000);
        document.addEventListener('visibilitychange', tick);
        return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick); };
    }, [reloadTerm, isPast]);

    const planned = React.useMemo(() => (termId ? state.terms[termId] ?? [] : []), [state.terms, termId]);
    const courseMap = React.useMemo(() => new Map(term?.courses.map((c) => [c.abbr, c]) ?? []), [term]);
    const live = places.file?.places;

    // Notices about changes in the planned courses (teacher, time, room, sections, capacity).
    const plannedAbbrs = React.useMemo(() => planned.map((p) => p.abbr), [planned]);
    const recheck = React.useCallback(() => { places.refresh(true); reloadTerm(); reqs.reload(); }, [places.refresh, reloadTerm, reqs.reload]);
    const changes = useChanges({
        termId,
        courses: courseMap,
        places: live,
        ready: !isPast && termLive && term?.id === termId && places.live && !!live,
        planned: plannedAbbrs,
        reqs: reqs.live ? reqs.file?.courses : undefined,
        recheck,
    });

    const setPlanned = React.useCallback((fn: (list: PlannedCourse[]) => PlannedCourse[]) => {
        if (!termId) return;
        update((s) => ({ ...s, terms: { ...s.terms, [termId]: fn(s.terms[termId] ?? []) } }));
    }, [termId, update]);

    const addCourse = (c: Course) => {
        setPlanned((list) => (list.some((p) => p.abbr === c.abbr) ? list : [...list, { abbr: c.abbr, picks: {}, color: nextColor(list) }]));
        setActiveAbbr(c.abbr);
        setQuery('');
    };
    // Courses fade out of the list before they are removed.
    const [leaving, setLeaving] = React.useState<Set<string>>(new Set());
    const leave = (abbrs: string[], then: () => void) => {
        setLeaving(new Set(abbrs));
        window.setTimeout(() => { then(); setLeaving(new Set()); }, 190);
    };
    const removeCourse = (abbr: string) => {
        setPlanned((list) => list.filter((p) => p.abbr !== abbr));
        if (activeAbbr === abbr) setActiveAbbr(undefined);
    };
    const pick = (abbr: string, type: string, st: string) => {
        setPlanned((list) => list.map((p) => (p.abbr === abbr ? { ...p, picks: { ...p.picks, [type]: st } } : p)));
    };

    const active = planned.find((p) => p.abbr === activeAbbr) ?? planned[0];
    const activeCourse = active ? courseMap.get(active.abbr) : undefined;

    // ---- search ----
    // Typing replaces your courses with the results; an empty field brings them back.
    // The level filter only narrows what a search finds.
    const browsing = !!query.trim();
    const results = React.useMemo(() => {
        if (!term) return [];
        const q = query.trim();
        if (!q) return [];
        const n = norm(q);
        const words = q.toLowerCase().split(/\s+/).filter(Boolean);
        return term.courses.filter((c) => {
            if (level !== 'all' && c.level !== level) return false;
            if (norm(c.abbr).includes(n)) return true;
            const hay = `${c.title} ${c.sections.map((s) => s.faculty).join(' ')}`.toLowerCase();
            return words.every((w) => hay.includes(w));
        }).slice(0, 60);
    }, [term, query, level]);

    // ---- calendar blocks, conflicts ----
    const { blocks, conflicts, unplaced, offGrid, credits, chosen } = React.useMemo(() => {
        const chosen: { p: PlannedCourse, c: Course, s: ReturnType<typeof withPlaces> }[] = [];
        let credits = 0;
        for (const p of planned) {
            const c = courseMap.get(p.abbr);
            if (!c) continue;
            credits += c.ects;
            for (const [type, st] of Object.entries(p.picks)) {
                const s = c.sections.find((x) => x.st === st && x.type === type);
                if (s) chosen.push({ p, c, s: withPlaces(c.abbr, s, live) });
            }
        }

        const conflicts = new Set<string>();
        chosen.forEach((a, i) => chosen.slice(i + 1).forEach((b) => {
            if (a.s.meetings.some((m) => b.s.meetings.some((n) => overlaps(m, n)))) {
                conflicts.add(`${a.c.abbr}|${a.s.st}`);
                conflicts.add(`${b.c.abbr}|${b.s.st}`);
            }
        }));

        const blocks: Block[] = [];
        for (const { p, c, s } of chosen) {
            s.meetings.forEach((m, mi) => [...m.days].forEach((day) => blocks.push({
                key: `${c.abbr}|${s.st}|${mi}|${day}`,
                abbr: c.abbr, st: s.st, color: p.color, day, start: m.start, end: m.end,
                room: s.room, faculty: s.faculty,
                active: c.abbr === active?.abbr,
                onClick: () => setActiveAbbr(c.abbr),
            })));
        }

        // Mark only the meetings that actually overlap (same day, same time).
        blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => {
            if (a.day === b.day && a.start < b.end && b.start < a.end && `${a.abbr}|${a.st}` !== `${b.abbr}|${b.st}`) {
                a.conflict = true;
                b.conflict = true;
            }
        }));

        if (preview) {
            const c = courseMap.get(preview.abbr);
            const s = c?.sections.find((x) => x.st === preview.st);
            const p = planned.find((x) => x.abbr === preview.abbr);
            if (c && s && p && p.picks[preview.type] !== s.st) {
                s.meetings.forEach((m, mi) => [...m.days].forEach((day) => blocks.push({
                    key: `ghost|${s.st}|${mi}|${day}`, abbr: c.abbr, st: s.st, color: p.color, day,
                    start: m.start, end: m.end, room: s.room, faculty: s.faculty, ghost: true,
                })));
            }
        }

        const unplaced = chosen.filter(({ s }) => !s.meetings.length);
        const offGrid: OffGridBlock[] = unplaced.map(({ p, c, s }) => ({
            key: `${c.abbr}|${s.st}`, abbr: c.abbr, st: s.st, color: p.color, online: s.online, faculty: s.faculty,
            active: c.abbr === active?.abbr,
            onClick: () => setActiveAbbr(c.abbr),
        }));
        return { blocks, conflicts, unplaced, offGrid, credits, chosen };
    }, [planned, courseMap, live, preview, active?.abbr]);

    const refresh = async () => {
        setRefreshing(true);
        await Promise.all([places.refresh(true), reloadTerm()]);
        window.setTimeout(() => setRefreshing(false), 500);
    };

    // Credits and weekly class time of courses that are fully chosen and clash-free.
    let okCredits = 0, okMinutes = 0;
    for (const p of planned) {
        const c = courseMap.get(p.abbr);
        if (!c) continue;
        const picked = typesOf(c).map((t) => c.sections.find((s) => s.type === t && s.st === p.picks[t]));
        if (picked.some((s) => !s || conflicts.has(`${c.abbr}|${s.st}`))) continue;
        okCredits += c.ects;
        for (const s of picked) for (const m of s!.meetings) okMinutes += (m.end - m.start) * m.days.length;
    }
    // Clear asks for a second click within 3 s.
    const [confirmClear, setConfirmClear] = React.useState(false);
    React.useEffect(() => {
        if (!confirmClear) return;
        const t = window.setTimeout(() => setConfirmClear(false), 3000);
        return () => window.clearTimeout(t);
    }, [confirmClear]);
    const clearAll = () => {
        if (!confirmClear) { setConfirmClear(true); return; }
        setConfirmClear(false);
        leave(planned.map((p) => p.abbr), () => {
            setActiveAbbr(undefined);
            if (termId) update((s) => ({ ...s, terms: { ...s.terms, [termId]: [] } }));
        });
    };

    const fileName = (term?.name ?? 'timetable').toLowerCase().replace(/\s+/g, '-');
    const picked = chosen.map(({ c, s }) => ({ c, s }));
    const canIcs = !!term && !!toIcs(term.id, term.name, term.start, term.end, []);
    const exportText = () => {
        if (term) download(`kestly-${fileName}.txt`, toText(term.name, term.start, term.end, picked), 'text/plain;charset=utf-8');
    };
    const exportCalendar = () => {
        const ics = term && toIcs(term.id, term.name, term.start, term.end, picked);
        if (!ics) return;
        download(`kestly-${fileName}.ics`, ics, 'text/calendar;charset=utf-8');
        window.open('https://calendar.google.com/calendar/r/settings/export', '_blank', 'noopener');
    };
    const exportPdf = (opts: PdfOptions) => {
        if (!term) return;
        const real = blocks.filter((b) => !b.ghost);
        const lanes = new Map<string, { lane: number, lanes: number }>();
        for (const d of new Set(real.map((b) => b.day))) for (const [k, v] of layout(real.filter((b) => b.day === d))) lanes.set(k, v);
        const pdfBlocks = real.map((b) => ({ ...b, ...lanes.get(b.key)! }));
        const courses = planned.flatMap((p) => {
            const mine = chosen.filter((x) => x.c.abbr === p.abbr);
            return mine.length ? [{ abbr: p.abbr, ects: mine[0].c.ects, color: p.color, sections: mine.map((x) => x.s.st).join(', ') }] : [];
        });
        download(`kestly-${fileName}.pdf`, toPdf(`${term.name} timetable`, pdfBlocks, courses, opts, look), 'application/pdf');
    };

    // Compact: hours sized from the room actually free in the scrolling area
    // (section bar, day names and the "No time" table included).
    const mainRef = React.useRef<HTMLElement>(null);
    const [fitHour, setFitHour] = React.useState<number>();
    React.useLayoutEffect(() => {
        const main = mainRef.current;
        if (!compact || !main || getComputedStyle(main).overflowY !== 'auto') { setFitHour(undefined); return; }
        const measure = () => {
            const cal = main.querySelector<HTMLElement>('.cal');
            const cell = main.querySelector<HTMLElement>('.cal-cell');
            if (!cal || !cell) return;
            const rows = Number(cal.style.getPropertyValue('--rows')) || 1;
            const hour = cell.getBoundingClientRect().height;
            // Height of everything that isn't an hour row (scrollHeight can't be used:
            // it never drops below the visible height, so the hours could never grow back).
            const content = [...main.children].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
            const other = content - rows * hour;
            setFitHour(Math.max(22, Math.min(64, Math.floor((main.clientHeight - other) / rows))));
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(main);
        main.querySelectorAll(':scope > :not(.cal-wrap)').forEach((el) => ro.observe(el));
        return () => ro.disconnect();
    }, [compact, blocks, unplaced.length, activeCourse?.abbr]);

    const regDates = keyDatesFor(termId);

    return (
        <div className="app">
            <header className="top">
                <a className="brand" href="/" aria-label="Kestly home">
                    <Logo />
                    <span className="brand-name">Kestly</span>
                </a>
                <PageNav current="craft" />
                <div className="spacer" />
                {/* Auto-update on: the status dot folds away with the Update button. */}
                <div className={`update-wrap ${settings.auto ? 'is-hidden' : ''}`} aria-hidden={settings.auto}>
                    <div className="update-fold"><LiveDot file={places.file} live={places.live} past={isPast} termId={termId} /></div>
                </div>
                {/* Auto-update on: the button folds away (seat numbers come by themselves). */}
                <div className={`update-wrap ${settings.auto ? 'is-hidden' : ''}`} aria-hidden={settings.auto}>
                    <div className="update-fold">
                        <button type="button" className="btn" onClick={refresh} disabled={refreshing || !termId || isPast} tabIndex={settings.auto ? -1 : undefined}
                            aria-label="Update seat numbers" title="Show the newest seat numbers Kestly has. Kestly reads the registrar by itself: every minute while seats change, every few minutes when they don't. This button doesn't make it read again.">
                            <svg className={`icon ${refreshing ? 'spin' : ''}`} viewBox="0 0 24 24" aria-hidden><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 3.5v5h-5" /></svg>
                            <span className="hide-sm">Update</span>
                        </button>
                    </div>
                </div>
                {terms.length > 0 && termId && <TermSelect terms={terms} value={termId} onChange={pickTerm} />}
                {/* Older semesters have no timeline: the button folds away. */}
                <div className={`update-wrap ${regDates ? '' : 'is-hidden'}`} aria-hidden={!regDates}>
                    <div className="update-fold">
                        <button type="button" className="btn" onClick={() => setMapOpen(true)} disabled={!regDates} tabIndex={regDates ? undefined : -1} aria-label="Timeline" title="Registration timeline: what happened, what's next, and when your year registers">
                            <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M3 12h4.5M10.5 12h3M16.5 12h4.5" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><path d="M9 12V6.5h6M15 12v5.5H9" /></svg>
                            <span className="hide-sm">Timeline</span>
                        </button>
                    </div>
                </div>
                <CraftSettingsMenu settings={settings} set={setSetting} reset={resetSettings} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion} />
                <ThemeButton theme={theme} onToggle={toggleTheme} />
            </header>

            <div className="layout">
                <aside className="side">
                    <div className="find">
                    <div className="search">
                        <svg className="icon" viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                        <input
                            type="search"
                            name="course-search"
                            // Not an address or a login: keep browser autofill and password managers out.
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            enterKeyHint="search"
                            data-form-type="other"
                            data-lpignore="true"
                            data-1p-ignore=""
                            placeholder="Search courses"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) addCourse(results[0]); if (e.key === 'Escape') setQuery(''); }}
                            aria-label="Search courses"
                        />
                    </div>
                    <Select
                        className="level-select"
                        align="right"
                        value={level}
                        options={LEVELS.map((l) => ({ value: l.value, label: l.label }))}
                        onChange={setLevel}
                        ariaLabel="Level"
                    />
                    </div>

                    {browsing && (
                        <ul className="results" key={`${query}|${level}`}>
                            {results.length === 0 && <li className="empty">No courses match.</li>}
                            {results.map((c, i) => {
                                const added = planned.some((p) => p.abbr === c.abbr);
                                return (
                                    <li key={c.abbr} className="result-item" style={{ '--i': Math.min(i, 12) } as React.CSSProperties}>
                                        <button type="button" className={`result ${added ? 'is-added' : ''}`} onClick={() => (added ? removeCourse(c.abbr) : addCourse(c))}>
                                            <span className="result-main">
                                                <span className="abbr">{c.abbr}</span>
                                                <span className="title">{c.title}</span>
                                                <span className="meta">{c.school}{QUAD}{c.ects} ECTS{QUAD}{c.sections.length} section{c.sections.length === 1 ? '' : 's'}</span>
                                            </span>
                                            <span className="add" aria-label={added ? 'Remove' : 'Add'}><AddRing added={added} /></span>
                                        </button>
                                        <button type="button" className="req-ring" onClick={() => setReqAbbr(c.abbr)}
                                            aria-label={`Requirements and priorities of ${c.abbr}`} title="Prerequisites and registration priority">
                                            <PRing />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {!browsing && (
                        <div className="mine">
                            <ul className="mine-list">
                                {planned.map((p) => {
                                    const c = courseMap.get(p.abbr);
                                    const types = c ? typesOf(c) : [];
                                    const missing = types.filter((t) => !p.picks[t] || !c?.sections.some((s) => s.st === p.picks[t]));
                                    const clash = c?.sections.some((s) => Object.values(p.picks).includes(s.st) && conflicts.has(`${c.abbr}|${s.st}`));
                                    return (
                                        <li key={p.abbr} className={`mine-item c${p.color} ${active?.abbr === p.abbr ? 'is-active' : ''} ${leaving.has(p.abbr) ? 'is-leaving' : ''}`}>
                                            <button type="button" className="mine-main" onClick={() => setActiveAbbr(p.abbr)}>
                                                <span className="swatch" />
                                                <span className="mine-text">
                                                    <span className="abbr">{p.abbr}</span>
                                                    <span className="title">{c?.title ?? 'Not offered this term'}</span>
                                                </span>
                                                {clash ? <span className="tag tag-bad">Clash</span>
                                                    : missing.length > 0 && <span className="tag">{missing.length} to pick</span>}
                                            </button>
                                            <button type="button" className="icon-btn icon-btn-info" onClick={() => setReqAbbr(p.abbr)}
                                                aria-label={`Requirements and priorities of ${p.abbr}`} title="Prerequisites and registration priority"><PGlyph size={10} /></button>
                                            <button type="button" className="icon-btn" onClick={() => leave([p.abbr], () => removeCourse(p.abbr))} aria-label={`Remove ${p.abbr}`}><Cross size={10} /></button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}
                    <div className="side-foot">
                        <div className="credits">
                            {/* github.com/Aoi-Kuro/kestly: a 404 until the repository is published. */}
                            <a className="credits-gh" href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label="Kestly on GitHub" title="Kestly on GitHub">
                                <svg viewBox="0 0 16 16" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>
                            </a>
                            <span className="credits-l" title="Courses with every section chosen and no clashes"><b>{okCredits}</b> ECTS</span>
                            <span className="credits-sep">|</span>
                            <span className="credits-r" title="Time in class per week, for those courses"><b>{Math.floor(okMinutes / 60)}</b> h <b>{okMinutes % 60}</b> minutes</span>
                        </div>
                        <div className="foot-actions">
                        <Menu
                            className="export"
                            disabled={!chosen.length || !term}
                            label={<><svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>Export</>}
                            items={[
                                { label: 'PDF', panel: (close) => <PdfPanel onDownload={exportPdf} close={close} /> },
                                { label: 'Text file', onSelect: exportText },
                                { label: 'Google Calendar', onSelect: exportCalendar, disabled: !canIcs },
                            ]}
                        />
                        <button type="button" className={`btn clear-btn ${confirmClear ? 'is-confirm' : ''}`} disabled={!planned.length}
                            onClick={clearAll} aria-label={confirmClear ? 'Confirm: remove all courses' : 'Remove all courses'}>
                            <svg className="icon" viewBox="0 0 24 24" aria-hidden><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                            {confirmClear ? 'Confirm' : 'Clear'}
                        </button>
                        </div>
                    </div>
                </aside>

                <main className="main" ref={mainRef}>
                    <div className={`sections-bar ${activeCourse && active ? '' : 'is-empty'}`} ref={bar}>
                        {activeCourse && active ? (
                            <div className="sections-swap" key={activeCourse.abbr}>
                                <div className="sections-course" title={`${activeCourse.abbr}${QUAD}${activeCourse.title}`}>
                                    <span className={`swatch c${active.color}`} />
                                    <span className="abbr">{activeCourse.abbr.split('/')[0]}</span>
                                </div>
                                <div className="sections-picks">
                                    {typesOf(activeCourse).map((type, ti, all) => {
                                        // Everything else already picked: other courses, and this course's other types.
                                        const others = chosen.filter((x) => !(x.c.abbr === activeCourse.abbr && x.s.type === type));
                                        const options = activeCourse.sections.filter((s) => s.type === type).flatMap((raw) => {
                                            const s = withPlaces(activeCourse.abbr, raw, live);
                                            // Full (or closed) sections: as any other, faded, or left out (the one you picked always stays).
                                            const full = isFull(s);
                                            if (full && settings.full === 'hide' && active.picks[type] !== s.st) return [];
                                            const dim = full && settings.full === 'dim' ? 'is-full' : '';
                                            const clashes = others
                                                .filter((x) => s.meetings.some((m) => x.s.meetings.some((n) => overlaps(m, n))))
                                                .map((x) => `${x.c.abbr} ${x.s.st}`);
                                            const when = <><b>{s.st}</b>{QUAD}{showWhen(s)}</>;
                                            const row = (
                                                <span className={`opt ${clashes.length ? 'has-clash' : ''} ${dim}`}>
                                                    <span className="opt-text">
                                                        <span className="opt-line">{when}</span>
                                                        <span className="opt-sub">{s.faculty || 'Instructor TBA'}</span>
                                                    </span>
                                                    {clashes.length > 0 && <span className="clash-tag" title={`Clashes with ${clashes.join(', ')}`}>Clash</span>}
                                                    <Seats enr={s.enr} cap={s.cap} />
                                                </span>
                                            );
                                            const short = (
                                                <span className={`opt opt-short ${clashes.length ? 'has-clash' : ''} ${dim}`}>
                                                    <span className="opt-line">{when}</span>
                                                    {clashes.length > 0 && <span className="clash-dot" title={`Clashes with ${clashes.join(', ')}`} />}
                                                    <Seats enr={s.enr} cap={s.cap} />
                                                </span>
                                            );
                                            return [{ value: s.st, label: row, short }];
                                        });
                                        const value = active.picks[type] && options.some((o) => o.value === active.picks[type]) ? active.picks[type] : '';
                                        return (
                                            <Select
                                                key={type}
                                                className="section-select"
                                                align={ti === all.length - 1 && all.length > 1 ? 'right' : 'left'}
                                                caption={<span title={typeName(type)}>{type}:</span>}
                                                value={value}
                                                options={[{ value: '', label: <span className="opt opt-none">Not selected</span>, short: <span className="opt-short opt-none">Not selected</span> }, ...options]}
                                                onChange={(st) => pick(activeCourse.abbr, type, st)}
                                                onPreview={(st) => setPreview(st && settings.preview ? { abbr: activeCourse.abbr, type, st } : null)}
                                            />
                                        );
                                    })}
                                </div>
                            </div>
                        ) : null}
                    </div>

                    {/* Goes by itself too, when a later check brings the schedule. */}
                    <LoadError text={error && (!term || !terms.length) ? 'Couldn’t load the schedule.' : null} busy={retrying} onRetry={retry} />
                    {!term && !error && <div className="loading"><span className="spinner" /> Loading schedule…</div>}

                    <div className="cal-wrap" key={termId}>
                        <Calendar blocks={blocks} offGrid={offGrid} fit={compact} fitHour={fitHour} sat={settings.sat} />
                    </div>
                </main>
            </div>
            {mapOpen && regDates && <RegMap dates={regDates} onClose={closeMap} />}
            {reqAbbr && (
                <ReqPanel
                    abbr={reqAbbr}
                    color={planned.find((p) => p.abbr === reqAbbr)?.color}
                    termName={term?.name}
                    reqs={reqs}
                    onClose={closeReq}
                />
            )}
            {changes.report && settings.notices && !mapOpen && !reqAbbr && <ChangesNotice report={changes.report} planned={planned} onClose={changes.dismiss} />}
        </div>
    );
};
