// Monitor's settings, kept in this browser (localStorage) and followed by other
// open tabs. "Reduce motion", "High contrast" and "Color
// blindness" are the whole site's (lib/motion.ts, lib/look.ts).

import React from 'react';

import { useReduceMotion } from '../lib/motion';
import { resetLook, useLook } from '../lib/look';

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
    /** The box with the numbers at the pointer, over a course's chart. */
    tips: boolean;
    metric: Metric;
    view: OpenView;
    filter: CourseFilter;
    mine: boolean;
    auto: boolean;
}

const KEY = 'kestly.tide';
export const DEFAULTS: TideSettings = { line: 'steps', points: false, tips: true, metric: 'pct', view: 'chart', filter: 'all', mine: false, auto: true };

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

export { motionOK } from '../lib/motion';

export const useTideSettings = () => {
    const [settings, setState] = React.useState<TideSettings>(read);
    const { reduceMotion, setReduceMotion } = useReduceMotion();
    useLook(); // follows a change made in another open tab

    React.useEffect(() => {
        const onStorage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) setState(read()); };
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

    /** Monitor's settings as at first (those of the whole site included); the Builder plan is untouched. */
    const reset = React.useCallback(() => {
        try { localStorage.removeItem(KEY); localStorage.removeItem(LAST_VIEW_KEY); } catch { /* private mode */ }
        setState(DEFAULTS);
        setReduceMotion(false);
        resetLook();
    }, [setReduceMotion]);

    return { settings, set, reset, reduceMotion, setReduceMotion };
};
