// Monitor's settings, kept in this browser (localStorage) and followed by other
// open tabs. "Reduce motion" is the whole site's (theme-init.js applies it
// before the first paint of every page).

import React from 'react';

/** Steps: each download's numbers held until the next. Smooth / Straight: a
 *  change spread over the time since the download before it. */
export type LineMode = 'steps' | 'smooth' | 'straight';
/** Seats taken or seats free, both as a share of the first capacity (so every
 *  section, and the course, share one scale). */
export type Metric = 'pct' | 'avail';
/** Which courses are listed: all, those with a free seat, or those whose every
 *  part (lecture, lab...) still has a section with a free seat. */
export type CourseFilter = 'all' | 'open' | 'joinable';
/** How a course opens: a chart, a table, or as the last one was left. */
export type OpenView = 'chart' | 'table' | 'last';

export interface TideSettings {
    line: LineMode;
    points: boolean;
    metric: Metric;
    view: OpenView;
    filter: CourseFilter;
    mine: boolean;
    auto: boolean;
}

const KEY = 'kestly.tide';
const MOTION_KEY = 'kestly.motion';
export const DEFAULTS: TideSettings = { line: 'steps', points: false, metric: 'pct', view: 'chart', filter: 'all', mine: false, auto: true };

const read = (): TideSettings => {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<TideSettings>;
        // Seat counts were a choice for a few hours: free seats became % available.
        const was = (v as { metric?: string }).metric;
        const metric: Metric = was === 'avail' || was === 'free' ? 'avail' : 'pct';
        return { ...DEFAULTS, ...v, metric };
    } catch {
        return DEFAULTS;
    }
};
/** Chart or table, as the last course was left (for "Last used"). */
const LAST_VIEW_KEY = 'kestly.tide.view';
/** What a course sheet shows: the chart, the table, or its requisites and priorities ("P"). */
export type SheetView = 'chart' | 'table' | 'reqs';
export const lastView = (): SheetView => {
    try { const v = localStorage.getItem(LAST_VIEW_KEY); return v === 'table' || v === 'reqs' ? v : 'chart'; } catch { return 'chart'; }
};
export const rememberView = (v: SheetView) => { try { localStorage.setItem(LAST_VIEW_KEY, v); } catch { /* private mode */ } };

const readMotion = () => { try { return localStorage.getItem(MOTION_KEY) === 'reduce'; } catch { return false; } };

/** Animations wanted: neither the site setting nor the device asks for less motion. */
export const motionOK = () => !document.documentElement.classList.contains('reduce-motion')
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useTideSettings = () => {
    const [settings, setState] = React.useState<TideSettings>(read);
    const [reduceMotion, setReduce] = React.useState(readMotion);

    React.useEffect(() => {
        const onStorage = (e: StorageEvent) => {
            if (e.key === KEY) setState(read());
            if (e.key === MOTION_KEY) {
                const r = readMotion();
                document.documentElement.classList.toggle('reduce-motion', r);
                setReduce(r);
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    const set = React.useCallback((patch: Partial<TideSettings>) => {
        setState((s) => {
            const next = { ...s, ...patch };
            try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
            return next;
        });
    }, []);

    const setReduceMotion = React.useCallback((on: boolean) => {
        try { if (on) localStorage.setItem(MOTION_KEY, 'reduce'); else localStorage.removeItem(MOTION_KEY); } catch { /* private mode */ }
        document.documentElement.classList.toggle('reduce-motion', on);
        setReduce(on);
    }, []);

    return { settings, set, reduceMotion, setReduceMotion };
};
